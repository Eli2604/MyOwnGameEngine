import * as THREE from 'three';
import { Pass, FullScreenQuad } from 'three/addons/postprocessing/Pass.js';
import SHADOW_RULES from '../files/rules/shadows.json' with { type: 'json' };

/**
 * Screen-space contact shadows (FEAT-346, AAA A12; docs/engine/rendering/shadows.md; numbers: src/files/rules/shadows.json
 * contact): the shadows too small for any map: a foot's sole on the ground, fingers on a rail, the gap under a crate.
 * From each pixel a short ray towards the sun (`length` m, the tier's `steps`, its start jittered by a still noise, by the
 * frame with the TAA on) through the scene's depth: blocked where the depth buffer's surface lies in front of the ray's
 * point by more than `bias` and less than `thickness` (a thinner thing than that: the ray passes behind it, no halo
 * behind a post). The blocked pixels are darkened by strength × the sun's share of the light, only where the nearest
 * cascade (render/shadowCascades.js) has the pixel in the sun (no shadow twice) and fading out between fadeFrom and far m.
 * Two draws after the scene (and the skin's SSS), before the AO: the mask into a target of its own (the tier's res of
 * the frame), then multiplied into the frame (its alpha, the skin's mask, kept; needsSwap false: the depth the next
 * passes read is the scene's, as before). On high and ultra only (the tier's contact.on).
 *
 *   contactMarch(p, sun, sceneZ, project, o) → the step blocked (0..) or -1   (the shader's march, for the tests)
 *   new ContactShadowPass(renderPass)            the pass (three's postprocessing Pass)
 *   installContactShadows(post)                  → the pass, after the skin's SSS (or the scene) in post.composer (once)
 */
export const CONTACT = SHADOW_RULES.contact;

/**
 * The march (view space, the camera looking down -z): from p along sun (unit, towards the sun), `steps` points over
 * `length`, the first at jitter of a step; project(q) → the screen point [u, v] (null: off the screen), sceneZ(u, v) →
 * the depth buffer's view z there. Blocked where sceneZ - q.z is in (bias, thickness). → the step's index, or -1.
 */
export function contactMarch(p, sun, sceneZ, project, { steps = 12, length = CONTACT.length, thickness = CONTACT.thickness, bias = CONTACT.bias, jitter = 0.5 } = {}) {
  for (let k = 0; k < steps; k++) {
    const t = ((k + jitter) / steps) * length;
    const q = [p[0] + sun[0] * t, p[1] + sun[1] * t, p[2] + sun[2] * t];
    const uv = project(q);
    if (!uv) return -1;
    const dz = sceneZ(uv[0], uv[1]) - q[2];
    if (dz > bias && dz < thickness) return k;
  }
  return -1;
}

const VERT = /* glsl */ `
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = vec4(position.xy, 0.0, 1.0);
}`;

/** The most steps the mask's loop takes (a constant count: the tier's steps under it). */
export const CONTACT_MAX = 16;

const MASK = /* glsl */ `
#define CONTACT_MAX ${CONTACT_MAX}
uniform sampler2D tDepth;
uniform highp sampler2DShadow tNear;
uniform mat4 uProj;
uniform mat4 uProjInv;
uniform mat4 uNearM;
uniform vec4 uNearBox;
uniform float uNearOn;
uniform vec3 uSun;
uniform vec4 uMarch;
uniform vec4 uFade;
varying vec2 vUv;
vec3 viewAt(vec2 uv, float d) {
  vec4 p = uProjInv * vec4(uv * 2.0 - 1.0, d * 2.0 - 1.0, 1.0);
  return p.xyz / p.w;
}
void main() {
  gl_FragColor = vec4(1.0);
  float d = textureLod(tDepth, vUv, 0.0).x;
  if (d >= 1.0) return;
  vec3 p = viewAt(vUv, d);
  float fade = 1.0 - smoothstep(uFade.x, uFade.y, -p.z);
  if (fade <= 0.0) return;
  // (in the sun by the nearest cascade: else the map's shadow is there already)
  float lit = 1.0;
  if (uNearOn > 0.5) {
    vec4 c = uNearM * vec4(p, 1.0);
    if (c.x > uNearBox.x && c.x < uNearBox.z && c.y > uNearBox.y && c.y < uNearBox.w && c.z < 1.0) lit = textureLod(tNear, vec3(c.xy, c.z - 2e-5), 0.0);
  }
  if (lit < 0.02) return;
  float j = fract(52.9829189 * fract(dot(gl_FragCoord.xy + uFade.z * 5.588238, vec2(0.06711056, 0.00583715))));
  int n = int(uMarch.w);
  float bias = uMarch.z * (1.0 - p.z * 0.02);
  float occ = 0.0;
  // (a loop of a constant count, no break round the depth read, the depth read at its one level: D3D11 through ANGLE)
  bool done = false;
  for (int k = 0; k < CONTACT_MAX; k++) {
    if (k < n && !done) {
      float t = (float(k) + j) / float(n) * uMarch.x;
      vec3 q = p + uSun * t;
      vec4 cq = uProj * vec4(q, 1.0);
      vec2 uv = cq.xy / cq.w * 0.5 + 0.5;
      if (uv.x < 0.0 || uv.x > 1.0 || uv.y < 0.0 || uv.y > 1.0) done = true;
      else {
        float dz = viewAt(uv, textureLod(tDepth, uv, 0.0).x).z - q.z;
        if (dz > bias && dz < uMarch.y) {
          occ = 1.0;
          done = true;
        }
      }
    }
  }
  gl_FragColor = vec4(vec3(1.0 - uFade.w * occ * fade * lit), 1.0);
}`;

const APPLY = /* glsl */ `
uniform sampler2D tMask;
varying vec2 vUv;
void main() {
  gl_FragColor = vec4(texture2D(tMask, vUv).rgb, 1.0);
}`;

const _v = new THREE.Vector3();

/** The pass: the mask, then the frame × the mask (needsSwap false). Its frame's values from set() each frame. */
export class ContactShadowPass extends Pass {
  constructor(renderPass) {
    super();
    this.needsSwap = false;
    this.renderPass = renderPass;
    this.on = false;
    this.res = 1;
    this.mask = new THREE.ShaderMaterial({
      name: 'contactShadowMask',
      uniforms: {
        tDepth: { value: null },
        tNear: { value: null },
        uProj: { value: new THREE.Matrix4() },
        uProjInv: { value: new THREE.Matrix4() },
        uNearM: { value: new THREE.Matrix4() },
        uNearBox: { value: new THREE.Vector4() },
        uNearOn: { value: 0 },
        uSun: { value: new THREE.Vector3(0, 1, 0) },
        uMarch: { value: new THREE.Vector4(CONTACT.length, CONTACT.thickness, CONTACT.bias, 12) },
        uFade: { value: new THREE.Vector4(CONTACT.fadeFrom, CONTACT.far, 0, 0) },
      },
      vertexShader: VERT,
      fragmentShader: MASK,
      depthTest: false,
      depthWrite: false,
    });
    this.apply = new THREE.ShaderMaterial({
      name: 'contactShadowApply',
      uniforms: { tMask: { value: null } },
      vertexShader: VERT,
      fragmentShader: APPLY,
      depthTest: false,
      depthWrite: false,
      transparent: true,
      // (the frame × the mask; its alpha, the skin's SSS mask, kept)
      blending: THREE.CustomBlending,
      blendEquation: THREE.AddEquation,
      blendSrc: THREE.ZeroFactor,
      blendDst: THREE.SrcColorFactor,
      blendSrcAlpha: THREE.ZeroFactor,
      blendDstAlpha: THREE.OneFactor,
    });
    this.quad = new FullScreenQuad(this.mask);
    this.tmp = null;
    this.frame = 0;
  }
  /**
   * This frame's: the tier's section (contact: on, steps, res), the sun towards sd (world, unit), its share of the light
   * (0..1: the strength scaled), the near cascades (render/shadowCascades.js NearCascades, or null), whether the TAA runs.
   */
  set(tier, sd, share, near, taa) {
    const C = tier?.contact;
    this.on = !!C?.on && share > 0.01 && !!sd;
    this.enabled = this.on;
    if (!this.on) return;
    const U = this.mask.uniforms, cam = this.renderPass?.camera;
    this.res = C.res || 1;
    U.uMarch.value.w = Math.max(1, Math.min(CONTACT_MAX, C.steps | 0));
    U.uFade.value.w = CONTACT.strength * Math.min(1, share);
    U.uFade.value.z = taa ? (this.frame = (this.frame + 1) % 8) : 0;
    if (cam) {
      cam.updateMatrixWorld();
      U.uSun.value.copy(_v.set(sd.x, sd.y, sd.z)).transformDirection(cam.matrixWorldInverse);
    }
    const S = near?.on ? near.shadow : null;
    const map = S?.map?.depthTexture ?? null;
    U.uNearOn.value = map && cam ? 1 : 0;
    if (U.uNearOn.value) {
      U.tNear.value = map;
      // (view space → the first tile: the cascade's matrix × the camera's place)
      U.uNearM.value.multiplyMatrices(S.getMatrix(0), cam.matrixWorld);
      const n = S.n, ins = S._cascadeData[0].x;
      U.uNearBox.value.set(ins / n, ins, (1 - ins) / n, 1 - ins);
    }
  }
  setSize(w, h) {
    this.tmp?.setSize(Math.max(1, Math.round(w * this.res)), Math.max(1, Math.round(h * this.res)));
  }
  render(renderer, writeBuffer, readBuffer) {
    const cam = this.renderPass?.camera;
    if (!this.on || !cam?.isPerspectiveCamera || !readBuffer.depthTexture) return;
    const w = Math.max(1, Math.round(readBuffer.width * this.res)), h = Math.max(1, Math.round(readBuffer.height * this.res));
    if (!this.tmp) this.tmp = new THREE.WebGLRenderTarget(w, h, { depthBuffer: false });
    else if (this.tmp.width !== w || this.tmp.height !== h) this.tmp.setSize(w, h);
    const U = this.mask.uniforms;
    U.tDepth.value = readBuffer.depthTexture;
    U.uProj.value.copy(cam.projectionMatrix);
    U.uProjInv.value.copy(cam.projectionMatrixInverse);
    const was = renderer.getRenderTarget(), auto = renderer.autoClear;
    renderer.autoClear = false;
    this.quad.material = this.mask;
    renderer.setRenderTarget(this.tmp);
    this.quad.render(renderer);
    this.apply.uniforms.tMask.value = this.tmp.texture;
    this.quad.material = this.apply;
    renderer.setRenderTarget(readBuffer);
    this.quad.render(renderer);
    U.tDepth.value = null;
    renderer.setRenderTarget(was);
    renderer.autoClear = auto;
  }
  dispose() {
    this.tmp?.dispose();
    this.mask.dispose();
    this.apply.dispose();
    this.quad.dispose();
  }
}

/** The pass in a PostFX's chain (render/post.js): after the skin's SSS, or the scene (once). */
export function installContactShadows(post) {
  if (!post?.composer || !post.renderPass) return null;
  if (post.contact) return post.contact;
  const p = (post.contact = new ContactShadowPass(post.renderPass));
  p.enabled = false;
  const after = post.skinSSS ?? post.renderPass;
  post.composer.insertPass(p, post.composer.passes.indexOf(after) + 1);
  return p;
}

import * as THREE from 'three';
import { Pass, FullScreenQuad } from 'three/addons/postprocessing/Pass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import SKIN from '../files/rules/skin.json' with { type: 'json' };
import { LIVE } from './quality.js';
import { SSS_STATE } from '../operator/skinA6.js';
import { deepRatio } from './skinPigment.js';

/**
 * (WP-SKINTONE) The kernel's strength by skin tone, per channel: the nearest figure's melanin's deep share over the reference tone's
 * (render/skinPigment.js deepRatio, skin.json pigment.scatter; SSS_STATE.melanin: operator/rig.js updateFace), 1 when none. Both
 * blurs take the middle + this × (the blur − the middle): a darker skin's red scattered less far.
 */
const KS = new Map();
export function sssToneScale(mel = SSS_STATE.melanin) {
  if (!Number.isFinite(mel)) return [1, 1, 1];
  const k = Math.round(mel * 2000);
  if (!KS.has(k)) KS.set(k, deepRatio(k / 2000));
  return KS.get(k);
}

/**
 * Separable subsurface scattering (FEAT-341, AAA A6), written from the paper (Jimenez, Zsolnai, Jarabo et al.,
 * "Separable Subsurface Scattering", 2015; no code of theirs: the AAA plan's D3/D4): the frame's skin blurred along the
 * skin's diffusion profile, across and then down, after the scene and before anything else of the chain. On the high and
 * ultra tiers only (figureLadder.sss: the kernel's samples; 0 off, where the pre-integrated diffuse alone is used).
 *
 *  - the mask: the operator's program writes the skin's pixels' alpha (operator/skinA6.js A6_MASK) while this pass is on
 *    (SSS_STATE.active: uA6.z): minus the specular's share f of the pixel's colour (by luminance, skin.json sss.specMin..1);
 *    every other pixel is left as it was;
 *  - the highlight kept out of the blur (WP-SKIN7): the blurs take a skin pixel's colour × (1 - f), and the down blur is
 *    drawn with a blend (out = blurred - frame × the frame's alpha, i.e. + f × its colour as drawn): the specular share
 *    added back sharp, from the frame itself (no specular target, no third draw, the same program both ways). The
 *    share's hue is the pixel's (one number a pixel goes through the alpha), its luminance the specular's;
 *  - the kernel's offsets in mm on the skin (sssKernel), turned to pixels by each pixel's depth and the camera's
 *    projection; a neighbour that is not skin, or a step deeper than `follow` (another surface: the nose over the cheek),
 *    gives the middle's colour instead;
 *  - across: the frame and its depth into a target of its own (the skin's depth kept in the alpha, the rest's alpha kept
 *    as -1 - a); down: back into the frame (needsSwap false: the depth the next passes read is the scene's, as before).
 *  Its cost: two full-screen passes, a pixel off the skin one tap each, a skin pixel `sss` taps each (17 high, 25 ultra).
 *
 *   sssKernel(n, strength, falloff, range) → Float32Array n × (r, g, b, offset mm), each channel summing to 1
 *   new SkinSSSPass(renderPass)            a pass (three's postprocessing Pass), on by the tier
 *   installSkinSSS(post)                   → the pass, inserted after post.renderPass in post.composer (once)
 *   stageSkinSSS(stage).draw(r, scene, camera, w, h) → the editor stage's frame with it (render/stage.js: the Rig, the
 *                                            bench's rig shots, the labs); false when off (the stage draws as before)
 */
const S = SKIN.sss, G = SKIN.profile.gaussians;
/** The separable kernel's profile (Jimenez's): the skin's Gaussians but the narrowest (the pixel's own), red's weights, each channel by its falloff. */
const KG = G.slice(1).map((g) => [g.rgb[0], g.v]);
export const SSS_NMAX = 25;
/** (FEAT-352) the most a skin pixel's colour (linear, before tone mapping) counts for in the blur (skin.json sss.clamp); NaN as 0. */
export const SSS_CLAMP = S.clamp ?? 256;
/** The blur's shader (for the tests: its guard). */
export const SSS_FRAG = () => FRAG;

/**
 * The separable kernel (n odd): offsets in mm closer together near the middle (quadratic), each sample's weight the
 * profile there × the span it stands for, each channel normalised; then the strength: the middle keeps 1 - strength.
 */
export function sssKernel(n, strength = S.strength, falloff = S.falloff, range = n > 20 ? 3 : 2) {
  const K = new Float32Array(n * 4), step = (2 * range) / (n - 1), off = [];
  for (let i = 0; i < n; i++) {
    const o = -range + i * step;
    off.push(Math.sign(o) * range * (Math.abs(o) / range) ** 2);
  }
  const sum = [0, 0, 0];
  for (let i = 0; i < n; i++) {
    const area = ((i > 0 ? Math.abs(off[i] - off[i - 1]) : 0) + (i < n - 1 ? Math.abs(off[i] - off[i + 1]) : 0)) / 2;
    for (let c = 0; c < 3; c++) {
      let p = 0;
      for (const [w, v] of KG) p += (w * Math.exp(-((off[i] / falloff[c]) ** 2) / (2 * v))) / Math.sqrt(2 * Math.PI * v);
      K[i * 4 + c] = area * p;
      sum[c] += K[i * 4 + c];
    }
    K[i * 4 + 3] = off[i];
  }
  const m = (n - 1) / 2;
  for (let i = 0; i < n; i++)
    for (let c = 0; c < 3; c++) {
      const w = K[i * 4 + c] / (sum[c] || 1);
      K[i * 4 + c] = i === m ? 1 - strength[c] + strength[c] * w : strength[c] * w;
    }
  K[m * 4 + 3] = 0;
  return K;
}

const FRAG = `#include <packing>
uniform sampler2D tColor;uniform sampler2D tDepth;uniform vec2 uDir;uniform float uNear;uniform float uFar;uniform float uPx;uniform float uMaxPx;
uniform float uFollow;uniform vec4 uK[${SSS_NMAX}];uniform int uN;uniform int uV;uniform vec3 uKs;
varying vec2 vUv;
// (WP-SKIN7) a skin pixel's colour less its specular share (across: the frame's alpha is -f; down: already without it)
vec3 dif(vec4 s){return uV==0?s.rgb*(1.+s.a):s.rgb;}
// (FEAT-352) a colour as the blur takes it: NaN 0, at most sss.clamp (the half-float frame's Inf, a NaN from the skin's
// shading: one such pixel by an eye was spread by the two blurs into a box the kernel's size, black once tone mapped, the
// user's "flickering black boxes"; a highlight past the clamp is white either way)
vec3 sssOk(vec3 v){return clamp(mix(v,vec3(0.),bvec3(isnan(v.x),isnan(v.y),isnan(v.z))),0.,${SSS_CLAMP.toFixed(1)});}
// a pixel's skin depth (m), < 0 not skin: across from the frame's mask and depth, down from the alpha the first pass kept
float skinZ(vec2 uv,vec4 c){
 if(uV==1)return c.a;
 if(c.a<-1.05||c.a>-${(S.specMin / 2).toFixed(5)})return -1.;
 float d=texture2D(tDepth,uv).x;if(d>=1.)return -1.;
 return -perspectiveDepthToViewZ(d,uNear,uFar);}
void main(){
 vec4 c=texture2D(tColor,vUv);float z=skinZ(vUv,c);
 // (off the skin: as it was across; left alone down)
 if(z<=0.){if(uV==1)discard;gl_FragColor=vec4(c.rgb,-1.);return;}
 c.rgb=sssOk(dif(c));float px=min(uPx/z,uMaxPx);vec3 sum=vec3(0.);
 for(int i=0;i<${SSS_NMAX};i++){if(i>=uN)break;vec4 k=uK[i];vec2 uv=vUv+uDir*(k.w*px);vec4 s=texture2D(tColor,uv);float zs=skinZ(uv,s);s.rgb=sssOk(dif(s));
  vec3 sc=zs>0.?mix(s.rgb,c.rgb,clamp(abs(zs-z)/uFollow,0.,1.)):c.rgb;sum+=k.rgb*sc;}
 gl_FragColor=vec4(c.rgb+uKs*(sum-c.rgb),uV==1?1.:z);}`;
const VERT = 'varying vec2 vUv;void main(){vUv=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}';

export class SkinSSSPass extends Pass {
  constructor(renderPass = null) {
    super();
    this.renderPass = renderPass;
    this.needsSwap = false;
    this.hMat = new THREE.ShaderMaterial({
      name: 'skinSSS',
      uniforms: {
        tColor: { value: null },
        tDepth: { value: null },
        uDir: { value: new THREE.Vector2() },
        uNear: { value: 0.1 },
        uFar: { value: 1000 },
        uPx: { value: 1 },
        uMaxPx: { value: 32 },
        uFollow: { value: S.follow },
        uK: { value: Array.from({ length: SSS_NMAX }, () => new THREE.Vector4()) },
        uN: { value: 0 },
        uV: { value: 0 },
        uKs: { value: new THREE.Vector3(1, 1, 1) },
      },
      vertexShader: VERT,
      fragmentShader: FRAG,
      depthTest: false,
      depthWrite: false,
      // (WP-SKIN7: blended both ways, so one program; across as if not (one, zero), down the specular added back: setBlend)
      blending: THREE.CustomBlending,
      blendEquationAlpha: THREE.AddEquation,
      blendSrcAlpha: THREE.OneFactor,
      blendDstAlpha: THREE.ZeroFactor,
    });
    this.setBlend(false);
    this.quad = new FullScreenQuad(this.hMat);
    this.tmp = null;
    this.n = 0;
  }
  /** The blend: across none (one, zero); down out = blurred - frame × its alpha (−f: + f × the frame's colour, sharp). */
  setBlend(down) {
    const m = this.hMat;
    m.blendEquation = down ? THREE.SubtractEquation : THREE.AddEquation;
    m.blendSrc = THREE.OneFactor;
    m.blendDst = down ? THREE.DstAlphaFactor : THREE.ZeroFactor;
  }
  set enabled(v) {
    this._on = !!v;
  }
  /** On while it is switched on, the tier has a kernel and the camera is a perspective one (its state tells the skin to mark itself). */
  get enabled() {
    const on = this._on !== false && this.kernelN() > 0 && this.renderPass?.camera?.isPerspectiveCamera !== false;
    SSS_STATE.active = on;
    return on;
  }
  /** The tier's kernel samples (odd, ≤ SSS_NMAX; 0 off). */
  kernelN() {
    const n = Math.min(SSS_NMAX, Math.max(0, Math.round(LIVE.figureLadder?.sss ?? 0)));
    return n > 2 ? n | 1 : 0;
  }
  setSize(w, h) {
    this.tmp?.setSize(w, h);
  }
  render(renderer, writeBuffer, readBuffer) {
    const cam = this.renderPass?.camera, n = this.kernelN();
    if (!cam?.isPerspectiveCamera || !readBuffer.depthTexture || !n) return;
    const w = readBuffer.width, h = readBuffer.height, U = this.hMat.uniforms;
    if (!this.tmp) this.tmp = new THREE.WebGLRenderTarget(w, h, { type: THREE.HalfFloatType, depthBuffer: false });
    else if (this.tmp.width !== w || this.tmp.height !== h) this.tmp.setSize(w, h);
    if (n !== this.n) {
      const K = sssKernel(n);
      for (let i = 0; i < SSS_NMAX; i++) U.uK.value[i].set(K[i * 4] ?? 0, K[i * 4 + 1] ?? 0, K[i * 4 + 2] ?? 0, (K[i * 4 + 3] ?? 0) * S.width);
      U.uN.value = this.n = n;
    }
    const range = n > 20 ? 3 : 2;
    U.uKs.value.fromArray(sssToneScale());
    U.uNear.value = cam.near;
    U.uFar.value = cam.far;
    // (pixels a mm of skin at 1 m: the frame's height over the view's height there)
    U.uPx.value = (0.001 * h * cam.projectionMatrix.elements[5]) / 2;
    U.uMaxPx.value = S.maxPx / (range * S.width);
    const was = renderer.getRenderTarget(), auto = renderer.autoClear;
    renderer.autoClear = false;
    U.tColor.value = readBuffer.texture;
    U.tDepth.value = readBuffer.depthTexture;
    U.uDir.value.set(1 / w, 0);
    U.uV.value = 0;
    this.setBlend(false);
    renderer.setRenderTarget(this.tmp);
    this.quad.render(renderer);
    U.tColor.value = this.tmp.texture;
    U.tDepth.value = null;
    U.uDir.value.set(0, 1 / h);
    U.uV.value = 1;
    this.setBlend(true);
    renderer.setRenderTarget(readBuffer);
    this.quad.render(renderer);
    renderer.setRenderTarget(was);
    renderer.autoClear = auto;
  }
  dispose() {
    this.tmp?.dispose();
    this.hMat.dispose();
    this.quad.dispose();
    SSS_STATE.active = false;
  }
}

/** The pass in a PostFX's chain (render/post.js), right after the scene (once). */
export function installSkinSSS(post) {
  if (!post?.composer || !post.renderPass) return null;
  if (post.skinSSS) return post.skinSSS;
  const rp = post.renderPass, p = (post.skinSSS = new SkinSSSPass(rp));
  post.composer.insertPass(p, post.composer.passes.indexOf(rp) + 1);
  // (the skin marks itself in the frame the pass will read: the switch taken as the scene is drawn, not a frame late)
  if (typeof rp.render === 'function') {
    const draw = rp.render.bind(rp);
    rp.render = (...a) => {
      void p.enabled; // (its getter sets SSS_STATE.active)
      return draw(...a);
    };
  }
  return p;
}

/**
 * The editor stage's frame with the skin's SSS (render/stage.js draw: it draws straight to its canvas, tone mapped there):
 * on the tiers with a kernel, the scene into a linear HDR target of the view's size (multisampled, its depth kept), the two
 * blurs, then three's output pass (the renderer's tone mapping and colour space) onto the canvas where the stage draws.
 */
export class StageSkinSSS {
  constructor() {
    this.cam = { camera: null };
    this.pass = new SkinSSSPass(this.cam);
    this.out = new OutputPass();
    this.out.renderToScreen = true;
    this.rt = null;
  }
  /**
   * → true when it drew the frame (into the default framebuffer's viewport the stage set), false when off. post (WP-PORTRAIT,
   * render/depthOfField.js StageDof): (r, target) → the target the output pass reads, after the SSS; given, the frame goes
   * through the target even where the tier has no SSS.
   */
  draw(r, scene, camera, w, h, post = null) {
    this.cam.camera = camera;
    const sss = this.pass.enabled;
    if (!sss && !post) return false;
    // (WP-HAIRSTRANDS: its samples skin.json sss.stageSamples, 4 as before: the hair's strands' edges resolved by them)
    if (!this.rt) this.rt = new THREE.WebGLRenderTarget(w, h, { type: THREE.HalfFloatType, samples: S.stageSamples ?? 4, depthTexture: new THREE.DepthTexture(w, h, THREE.UnsignedIntType) });
    else if (this.rt.width !== w || this.rt.height !== h) this.rt.setSize(w, h);
    const was = r.getRenderTarget();
    r.setRenderTarget(this.rt);
    r.render(scene, camera);
    if (sss) this.pass.render(r, null, this.rt);
    const src = post ? post(r, this.rt) : this.rt;
    r.setRenderTarget(was);
    this.out.render(r, null, src);
    return true;
  }
  dispose() {
    this.rt?.dispose();
    this.pass.dispose();
    this.out.dispose();
  }
}
/** The stage's helper (made the first time; freed with the stage: its life). */
export function stageSkinSSS(stage) {
  if (!stage.skinSSS) {
    stage.skinSSS = new StageSkinSSS();
    stage.life?.own?.(stage.skinSSS);
  }
  return stage.skinSSS;
}

import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { GTAOPass } from 'three/addons/postprocessing/GTAOPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { SMAAPass } from 'three/addons/postprocessing/SMAAPass.js';
import { FXAAShader } from 'three/addons/shaders/FXAAShader.js';
import { Pass } from 'three/addons/postprocessing/Pass.js';
import { GroundFogPass } from './weatherZones.js';

/**
 * The frame's post-processing (render/view.js; Graphics › Quality, render/quality.js):
 *
 *   scene     drawn into a half-float target (linear, HDR: a fire, the sun on metal can be > 1)
 *   overlay   the flames, sparks and spray (the view's overlay scene) over it: before the bloom,
 *             so fire glows. Right after the scene they test the scene's own depth buffer; after
 *             the ambient occlusion (its pass swaps the targets) they test GTAO's depth texture
 *   ao        GTAO: the light that reaches a crevice, a corner, under the eaves is less. From the
 *             scene's own depth (the target's depth texture; the normals from it): the scene is
 *             not drawn a second time for its normals, which doubled the frame's draw calls
 *   fog       the weather zones' fog banks as a volume (render/weatherZones.js GroundFogPass):
 *             from the scene's depth; on only while a zone has fog
 *   bloom     what is brighter than white bleeds light round it (UnrealBloom, from the HDR): only
 *             the part over its threshold (a soft knee), each pixel's share clamped (BLOOM_CLAMP),
 *             so a patch of fire glows and a few very hot pixels, or a wall lit just over white,
 *             do not flood the frame (three's own pass let a pixel's whole colour through once it
 *             was over the threshold)
 *   output    tone mapping (the renderer's: ACES filmic) and sRGB
 *   grade     a gentle grade: contrast, saturation, warm lights against cool shadows, a vignette
 *   aa        SMAA or FXAA (the canvas's own multisampling does not reach into the targets)
 *
 * Passes are switched on and off (pass.enabled) and never added or removed: no shader of the
 * scene compiles again for a change of quality.
 */
export class PostFX {
  constructor(renderer, scene, camera, overlay) {
    this.renderer = renderer;
    this.scene = scene;
    this.camera = camera;
    this.overlayScene = overlay;
    const size = renderer.getDrawingBufferSize(new THREE.Vector2());
    const rt = new THREE.WebGLRenderTarget(size.x, size.y, { type: THREE.HalfFloatType, depthBuffer: true });
    const composer = new EffectComposer(renderer, rt);
    this.composer = composer;
    this.renderPass = new RenderPass(scene, camera);
    composer.addPass(this.renderPass);
    // the overlay straight after the scene (its depth buffer) when there is no AO
    this.overlayEarly = new OverlayPass(this, false);
    composer.addPass(this.overlayEarly);
    const ao = new GTAOPass(scene, camera, size.x, size.y);
    ao.updateGtaoMaterial({ radius: 0.45, distanceExponent: 1.5, thickness: 1.2, distanceFallOff: 1, scale: 1.25, samples: 12 });
    ao.blendIntensity = 0.85;
    // its depth: the scene's own, as drawn into the composer's target (two targets, swapped by
    // the passes: the one the scene was drawn into this frame, taken as it comes)
    for (const t of [composer.renderTarget1, composer.renderTarget2]) t.depthTexture = new THREE.DepthTexture(size.x, size.y, THREE.UnsignedIntType);
    ao.setGBuffer(composer.renderTarget2.depthTexture);
    const aoRender = ao.render.bind(ao);
    ao.render = (renderer, writeBuffer, readBuffer, dt, mask) => {
      const d = readBuffer.depthTexture;
      if (d && ao.depthTexture !== d) {
        ao.depthTexture = d;
        ao.gtaoMaterial.uniforms.tDepth.value = d;
        ao.pdMaterial.uniforms.tDepth.value = d;
      }
      aoRender(renderer, writeBuffer, readBuffer, dt, mask);
    };
    this.ao = ao;
    composer.addPass(ao);
    this.overlayLate = new OverlayPass(this, true);
    composer.addPass(this.overlayLate);
    this.groundFog = new GroundFogPass();
    // (its depth: the scene's; after the ambient occlusion the target holds none: the one that pass read this frame)
    this.groundFog.depthOf = () => (this.ao.enabled ? this.ao.depthTexture : null);
    composer.addPass(this.groundFog);
    this.bloom = new UnrealBloomPass(new THREE.Vector2(size.x, size.y), 0.45, 0.5, 1.0);
    softBloom(this.bloom);
    composer.addPass(this.bloom);
    composer.addPass(new OutputPass());
    this.grade = new ShaderPass(GRADE);
    composer.addPass(this.grade);
    this.smaa = new SMAAPass(size.x, size.y);
    composer.addPass(this.smaa);
    this.fxaa = new ShaderPass(FXAAShader);
    composer.addPass(this.fxaa);
    this.beforeOverlay = null; // (view: the flames' depth uniforms)
    this.configure({ ao: true, bloom: true, aa: 'smaa', grade: true, aoSamples: 12 });
  }

  configure(p) {
    this.ao.enabled = !!p.ao;
    if (p.ao && p.aoSamples && this.aoSamples !== p.aoSamples) {
      this.ao.updateGtaoMaterial({ samples: p.aoSamples });
      this.aoSamples = p.aoSamples;
    }
    this.overlayEarly.enabled = !p.ao;
    this.overlayLate.enabled = !!p.ao;
    this.bloom.enabled = !!p.bloom;
    this.grade.enabled = !!p.grade;
    this.smaa.enabled = p.aa === 'smaa';
    this.fxaa.enabled = p.aa === 'fxaa';
  }

  setSize(w, h, pixelRatio) {
    this.composer.setPixelRatio(pixelRatio);
    this.composer.setSize(w, h);
    const W = Math.round(w * pixelRatio), H = Math.round(h * pixelRatio);
    this.fxaa.material.uniforms.resolution.value.set(1 / W, 1 / H);
    this.grade.material.uniforms.uAspect.value = W / Math.max(1, H);
  }

  render() {
    this.composer.render();
  }

  /**
   * The passes' programs started compiling at once, in the background where the browser can
   * (KHR_parallel_shader_compile): first drawn, each was compiled then and waited on (the ambient
   * occlusion's ~5 s on D3D, the page held while a scene came in). Every material of every pass,
   * as drawn into the composer's targets; a pass off now is compiled for when it is switched on.
   */
  precompile() {
    const R = this.renderer;
    const mats = new Set();
    const grab = (v) => (v?.isMaterial ? mats.add(v) : Array.isArray(v) ? v.forEach(grab) : null);
    for (const p of this.composer.passes) for (const k of Object.keys(p)) grab(p[k]);
    const geo = new THREE.PlaneGeometry(2, 2);
    const cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
    const was = R.getRenderTarget();
    R.setRenderTarget(this.composer.readBuffer);
    for (const m of mats) {
      try {
        R.compile(new THREE.Mesh(geo, m), cam);
      } catch {
        // (compiled when first drawn, then)
      }
    }
    R.setRenderTarget(was);
    return mats.size;
  }
}

/** The most a pixel gives the bloom (its luminance over the threshold, linear HDR). */
export const BLOOM_CLAMP = 4;

/** The bloom's bright pass: what is over the threshold (soft knee), clamped. */
function softBloom(bloom) {
  const U = bloom.highPassUniforms;
  U.uClamp = { value: BLOOM_CLAMP };
  U.uKnee = { value: 0.5 };
  const m = bloom.materialHighPassFilter;
  m.fragmentShader = /* glsl */ `
uniform sampler2D tDiffuse;
uniform float luminosityThreshold, uClamp, uKnee;
varying vec2 vUv;
void main() {
  vec3 c = texture2D(tDiffuse, vUv).rgb;
  // (a pixel that is not a number gives nothing; one past the half float's range (a flash, the sun's
  // glint: +Inf) as the largest: else Inf * 0 below is NaN, and the blur spreads it over the frame, black)
  if (!(c.r == c.r && c.g == c.g && c.b == c.b)) c = vec3(0.0);
  c = clamp(c, vec3(0.0), vec3(6.0e4));
  float v = luminance(c);
  float t = luminosityThreshold, k = max(uKnee * t, 1e-4);
  float soft = clamp(v - t + k, 0.0, 2.0 * k);
  soft = soft * soft / (4.0 * k);
  float over = max(soft, v - t);
  c *= min(over, uClamp) / max(v, 1e-4);
  gl_FragColor = vec4(c, 1.0);
}`;
  m.needsUpdate = true;
}

/** The view's overlay scene (flames, sparks, spray) drawn into the frame being built. */
class OverlayPass extends Pass {
  constructor(post, late) {
    super();
    this.post = post;
    this.late = late;
    this.needsSwap = false;
  }

  render(renderer, writeBuffer, readBuffer) {
    const P = this.post;
    // (after the AO the target holds no depth of the scene: GTAO's own depth texture, the hardware test off)
    const depth = this.late ? P.ao.depthTexture : null;
    P.beforeOverlay?.(depth);
    const mats = [];
    if (this.late)
      P.overlayScene.traverse((o) => {
        if (o.material && o.material.depthTest) {
          mats.push(o.material);
          o.material.depthTest = false;
        }
      });
    const auto = renderer.autoClear;
    renderer.autoClear = false;
    renderer.setRenderTarget(readBuffer);
    renderer.render(P.overlayScene, P.camera);
    renderer.autoClear = auto;
    for (const m of mats) m.depthTest = true;
  }
}

/** The grade, in display space (after tone mapping). */
const GRADE = {
  uniforms: {
    tDiffuse: { value: null },
    uContrast: { value: 1.06 },
    uSaturation: { value: 1.08 },
    uWarm: { value: new THREE.Vector3(1.02, 1.0, 0.97) },
    uCool: { value: new THREE.Vector3(0.97, 0.99, 1.03) },
    uVignette: { value: 0.22 },
    uAspect: { value: 16 / 9 },
    uNight: { value: 0 }, // 0 day .. 1 night: the night's tone (render/view.js)
  },
  vertexShader: /* glsl */ `
varying vec2 vUv;
void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
  fragmentShader: /* glsl */ `
uniform sampler2D tDiffuse;
uniform float uContrast, uSaturation, uVignette, uAspect, uNight;
uniform vec3 uWarm, uCool;
varying vec2 vUv;
void main() {
  vec4 c = texture2D(tDiffuse, vUv);
  vec3 col = c.rgb;
  float l = dot(col, vec3(0.2126, 0.7152, 0.0722));
  // the night's tone: what is dimly lit is seen by the rods (grey-blue, its colour gone); what a lamp,
  // a fire, a window lights keeps its colour. The contrast eased, so the darks are not crushed to black
  float rods = uNight * (1.0 - smoothstep(0.04, 0.3, l));
  col = mix(col, vec3(l) * vec3(0.8, 0.93, 1.22), 0.75 * rods);
  float contrast = mix(uContrast, 1.0, uNight);
  // split toning: the lights a touch warm, the shadows a touch cool
  col *= mix(uCool, uWarm, smoothstep(0.15, 0.75, l));
  // contrast round the middle grey, a gentle S
  col = clamp((col - 0.5) * contrast + 0.5, 0.0, 1.0);
  col = mix(col, col * col * (3.0 - 2.0 * col), 0.15);
  l = dot(col, vec3(0.2126, 0.7152, 0.0722));
  col = mix(vec3(l), col, uSaturation);
  // the vignette
  vec2 d = (vUv - 0.5) * vec2(uAspect, 1.0);
  col *= 1.0 - uVignette * smoothstep(0.35, 1.05, length(d));
  gl_FragColor = vec4(clamp(col, 0.0, 1.0), c.a);
}`,
};

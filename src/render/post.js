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
import { MediaPass } from './media.js';
import { TemporalAA, SceneMark, MotionPass, TAAPass } from './taa.js';
import { clearVelocity, velocityWrites, materialWrites } from './velocity.js';
import { SSRPass, ssrConfig } from './ssr.js';
import { FroxelFogPass, vfogConfig } from './froxelFog.js';
import { installSpecOcc, soFrame, soConfig, installBentNormals, bentConfig, bounceConfig } from './specularOcclusion.js';
import { DofPass } from './depthOfField.js';

/**
 * The frame's post-processing (render/view.js; Graphics › Quality, render/quality.js):
 *
 *   scene     drawn into a half-float target (linear, HDR: a fire, the sun on metal can be > 1)
 *   overlay   the flames, sparks and spray (the view's overlay scene) over it: before the bloom,
 *             so fire glows. Right after the scene they test the scene's own depth buffer; after
 *             the ambient occlusion (its pass swaps the targets) they test GTAO's depth texture
 *   ao        GTAO: the light that reaches a crevice, a corner, under the eaves is less (on high and ultra its blend
 *             specular-aware: Lagarde's specular occlusion on the pixel's specular share, render/specularOcclusion.js; and
 *             WP-FOG2, its bent normal beside the AO: the diffuse by the sky through the open cone, the specular by the
 *             cones' overlap, the tier's aoBent). From the
 *             scene's own depth (the target's depth texture; the normals from it): the scene is
 *             not drawn a second time for its normals, which doubled the frame's draw calls
 *   ssr       (WP-SSR, AAA-14; render/ssr.js) screen-space reflections, on high and ultra with the TAA: a ray from each
 *             half-resolution pixel marched against the scene's depth, jittered by the surface's roughness (the third
 *             output below), the colour it meets mixed in by the Fresnel; where it misses, the sky's or the probe's
 *             reflection the surface was drawn with. Never draws the scene: reads its colour, depth and material output
 *   vfog      (WP-FOG, AAA-24; render/froxelFog.js) the volumetric fog: a froxel volume of the weather's local medium (fog,
 *             mist, rain, dust, the fire's smoke) to the tier's far, lit by the sun through its shadow map and by the
 *             nearest lamps, integrated front to back and laid over the frame (three small draws, none of the scene); the
 *             material fog and the aerial perspective (the far look) unchanged. Medium and up, Graphics › Volumetric fog
 *   fog       the weather zones' fog banks as a volume (render/weatherZones.js GroundFogPass):
 *             from the scene's depth; on only while a zone has fog
 *   guard     the firefly guard (FIREFLY): a value that is not a number black, +Inf and anything
 *             over FIREFLY_CAP brought to it, and (the tier's firefly: 2) a lone pixel far over all
 *             its neighbours pulled down to them: one bad sample (a stray HDR value off a particle,
 *             a specular NaN) is not spread by the bloom and the lens into a white blob
 *   dof       (WP-PORTRAIT; render/depthOfField.js DofPass) the depth of field of a thin lens, the films' gather; off unless the
 *             link asks for it (&dof=1, &fstop=, &focus=) and the tier has it (medium at half resolution, high and ultra full);
 *             before the TAA, which resolves its taps with the frame's jitter
 *   bloom     what is brighter than white bleeds light round it (UnrealBloom, from the HDR): only
 *             the part over its threshold (a soft knee), each pixel's share clamped (BLOOM_CLAMP),
 *             so a patch of fire glows and a few very hot pixels, or a wall lit just over white,
 *             do not flood the frame (three's own pass let a pixel's whole colour through once it
 *             was over the threshold)
 *   output    tone mapping (the renderer's: ACES filmic) and sRGB
 *   grade     a gentle grade: contrast, saturation, warm lights against cool shadows, a vignette
 *   aa        SMAA or FXAA (the canvas's own multisampling does not reach into the targets); or, where the tier has
 *             TAA (render/taa.js, FEAT-339), neither: the motion (MotionPass, after the overlay: the camera's from the
 *             depth and the velocity target's, render/velocity.js) and the temporal resolve with its sharpening
 *             (TAAPass, the last: at the display's size where the tier upscales, TAAU)
 *
 * The scene's target has a second colour output, the velocity (RGBA16F: each surface's own motion on the screen,
 * the reactive mask, whether it wrote one): render/velocity.js; SceneMark notes which of the two targets the scene
 * was drawn into this frame. Only the scene's draw and the overlay's write it, and only with the TAA on
 * (velocityWrites around them): every other pass draws into the same two targets with their velocity draw buffer
 * off, so a pass with no output for it (three's OutputPass, a raw GLSL 1 program) is a valid draw (WP-TAA2). A third,
 * 'material' (RGBA8: the roughness, the metalness and whether to trace a reflection, the normal map's detail (WP-SSR2):
 * render/velocity.js), is drawn into with the velocity only while the SSR is on (materialWrites): 4 bytes a pixel, no
 * second draw of the scene (WP-SSR).
 *
 * The TAA safe by default (WP-TAA2): off, with the tier's SMAA/FXAA, where the renderer has no velocity
 * (renderer.velocityWhyNot: no float colour buffers, not WebGL 2), where a pass of its chain throws or its programs
 * do not link, or where its first frames come out black while their input is not (TAAPass's check: a few texels read
 * once); a warning once (taaFail, onTaaFail: the view's TAAU canvas back).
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
    const rt = new THREE.WebGLRenderTarget(size.x, size.y, { type: THREE.HalfFloatType, depthBuffer: true, count: 3 });
    // (the velocity output: render/velocity.js; read texel by texel)
    rt.textures[1].name = 'velocity';
    rt.textures[1].minFilter = rt.textures[1].magFilter = THREE.NearestFilter;
    // (WP-SSR: the material output, RGBA8 (R roughness, G the reflection mask and metalness, B A the normal map's detail:
    // WP-SSR2), read texel by texel: render/ssr.js)
    const mt = rt.textures[2];
    mt.name = 'material';
    mt.format = THREE.RGBAFormat;
    mt.type = THREE.UnsignedByteType;
    mt.minFilter = mt.magFilter = THREE.NearestFilter;
    const composer = new EffectComposer(renderer, rt);
    this.composer = composer;
    this.renderPass = new RenderPass(scene, camera);
    // (the scene's draw writes the velocity with the TAA on; nothing else does: render/velocity.js velocityWrites)
    const sceneRender = this.renderPass.render.bind(this.renderPass);
    this.renderPass.render = (...a) => {
      velocityWrites(this.taaOn);
      try {
        sceneRender(...a);
      } finally {
        velocityWrites(false);
      }
    };
    composer.addPass(this.renderPass);
    // (the TAA: off where the renderer cannot draw the velocity; render/velocity.js velocitySupport)
    this.taaWhyNot = renderer.velocityOn ? '' : renderer.velocityWhyNot || 'the velocity output is not installed on this renderer';
    this.taaBroken = '';
    this.taaOn = false;
    this.onTaaFail = null;
    // (TAA: the target the scene went into this frame, its depth and velocity read by the motion pass)
    this.temporal = new TemporalAA();
    composer.addPass(new SceneMark(this));
    // the overlay straight after the scene (its depth buffer) when there is no AO
    this.overlayEarly = new OverlayPass(this, false);
    composer.addPass(this.overlayEarly);
    const ao = new GTAOPass(scene, camera, size.x, size.y);
    ao.updateGtaoMaterial({ radius: 0.45, distanceExponent: 1.5, thickness: 1.2, distanceFallOff: 1, scale: 1.25, samples: 12 });
    ao.blendIntensity = 0.85;
    // (AAA-24: its blend specular-aware, Lagarde's specular occlusion on the specular share: render/specularOcclusion.js)
    installSpecOcc(ao);
    this.soOn = false;
    this.soStrength = 0;
    // (WP-FOG2: its shader made to find the bent normal too, beside the AO in its target; used where the tier has it)
    this.bentReady = installBentNormals(ao);
    this.bentStrength = 0;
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
      // (the material output only while it is drawn: the AO alone otherwise)
      soFrame(ao, { depth: d, mat: this.soOn && this.matOn ? readBuffer.textures?.[2] : null, camera: this.camera, width: readBuffer.width, height: readBuffer.height, strength: this.soStrength, bent: this.bentStrength, bounce: this.bounceStrength ?? 0 });
      aoRender(renderer, writeBuffer, readBuffer, dt, mask);
    };
    this.ao = ao;
    composer.addPass(ao);
    this.overlayLate = new OverlayPass(this, true);
    composer.addPass(this.overlayLate);
    // TAA's motion: the camera's and each surface's own, the reactive mask (render/taa.js; off without TAA)
    this.motion = new MotionPass(this, this.temporal);
    composer.addPass(this.motion);
    // WP-SSR: the screen-space reflections, over the frame before the media, the bloom and the tone mapping (render/ssr.js;
    // on high and ultra with the TAA; it reads the scene's colour, depth and material output, never draws the scene)
    this.ssr = new SSRPass(this);
    composer.addPass(this.ssr);
    // WP-FOG (AAA-24): the volumetric fog, over the frame and its reflections, before the media's fog banks (render/froxelFog.js)
    this.vfog = new FroxelFogPass(this);
    this.vfogUserOff = false;
    composer.addPass(this.vfog);
    // the participating media in one march: the fog banks, the dust, the air grid's smoke (render/media.js)
    this.groundFog = new MediaPass();
    // (its depth: the scene's; after the ambient occlusion the target holds none: the one that pass read this frame)
    // (and without it the scene's own target's: the volumetric fog may have copied the frame into the other one)
    this.groundFog.depthOf = () => (this.ao.enabled ? this.ao.depthTexture : this.sceneTarget?.depthTexture ?? null);
    composer.addPass(this.groundFog);
    // the firefly guard: no value past what the frame can hold reaches the bloom, the tone mapping or the lens
    this.firefly = new ShaderPass(FIREFLY);
    this.firefly.uniforms.uTexel.value.set(1 / size.x, 1 / size.y);
    composer.addPass(this.firefly);
    // WP-PORTRAIT: the depth of field (render/depthOfField.js), in the HDR before the bloom and the TAA; off unless the link asks
    this.dof = new DofPass(this);
    composer.addPass(this.dof);
    this.bloom =new UnrealBloomPass(new THREE.Vector2(size.x, size.y), 0.45, 0.5, 1.0);
    softBloom(this.bloom);
    composer.addPass(this.bloom);
    composer.addPass(new OutputPass());
    this.grade = new ShaderPass(GRADE);
    composer.addPass(this.grade);
    // the senses (PLAN3 DF): the unseen's shimmer, your blindness, the dust in your eyes, double sight (off unless needed)
    this.senses = new ShaderPass(SENSES);
    this.senses.enabled = false;
    composer.addPass(this.senses);
    this.smaa = new SMAAPass();
    composer.addPass(this.smaa);
    this.fxaa = new ShaderPass(FXAAShader);
    composer.addPass(this.fxaa);
    // TAA's resolve and RCAS, the chain's last (render/taa.js)
    this.taaPass = new TAAPass(this, this.temporal, this.motion);
    composer.addPass(this.taaPass);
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
    // (the guard by the tier: 2 the cap and the lone hot pixels pulled down to their neighbours, 1 the cap alone)
    const ff = p.firefly ?? 2;
    this.firefly.enabled = ff > 0;
    this.firefly.uniforms.uSpeckle.value = ff > 1 ? FIREFLY_SPECKLE : 0;
    this.grade.enabled = !!p.grade;
    // TAA where the tier has it (p.taa: render/quality.js TIER_SECTIONS.taa) and the view allows it (p.taaOff: ?taa=0, the cinema)
    this.lastConfig = p;
    const want = !!p.taa?.on && !p.taaOff;
    const why = this.taaWhyNot || this.taaBroken;
    if (want && why && !this.taaWarned) {
      this.taaWarned = true;
      console.warn(`[post] TAA off, the tier's ${p.aa ?? 'smaa'} instead: ${why}`);
    }
    const taa = want && !why;
    this.taaOn = taa;
    this.temporal.configure(p.taa, taa);
    this.motion.enabled = this.taaPass.enabled = taa;
    // WP-SSR: where the tier has it (p.ssr: render/quality.js TIER_SECTIONS.ssr) and the TAA is on; the scene's material output drawn only then
    if (this.ssr) {
      const S = ssrConfig(p.ssr, { taa, off: !!p.ssrOff });
      this.ssrOn = S.on;
      this.ssr.enabled = S.on;
      if (S.on) this.ssr.configure(S);
      else this.ssr.setBlend?.(null);
      // (WP-SSR2: the window glass and the sea trace their own rays where the tier has it: render/waterMirror.js copies the scene for them)
      this.ssrBlendOn = S.on && !!S.blend;
    }
    // AAA-24: the specular occlusion where the tier has it and the AO is on (its material output drawn with the TAA)
    const so = soConfig(p.specOcc, { ao: !!p.ao });
    this.soOn = so.on;
    this.soStrength = so.strength;
    // WP-FOG2: GTAO's bent normals where the tier has them and the AO is on (the diffuse and the specular occlusion by them)
    this.bentStrength = bentConfig(p.aoBent, { ao: !!p.ao, ready: !!this.bentReady }).strength;
    // WP-FACELIGHT: GTAO's multi-bounce colour where the tier has it and the AO is on (skin warm, not grey; render/specularOcclusion.js)
    this.bounceStrength = bounceConfig(p.aoBounce, { ao: !!p.ao }).strength;
    this.matOn = taa && (!!this.ssrOn || so.on);
    if (this.ssr) materialWrites(this.matOn);
    // AAA-24: the volumetric fog where the tier has it and the settings do not turn it off
    if (this.vfog) {
      const V = vfogConfig(p.vfog, { off: !!p.vfogOff || this.vfogUserOff });
      this.vfogOn = V.on;
      this.vfog.enabled = V.on;
      if (V.on) this.vfog.configure(V);
    }
    this.smaa.enabled = !taa && p.aa === 'smaa';
    this.fxaa.enabled = !taa && p.aa === 'fxaa';
    // WP-PORTRAIT: the depth of field where the tier has it (p.dof: render/quality.js TIER_SECTIONS.dof) and the lens is on
    this.dof?.configure(p.dof);
  }

  /** displayRatio: TAAU's (the canvas's pixels per CSS pixel, above the chain's pixelRatio); none: the chain's size. */
  setSize(w, h, pixelRatio, displayRatio = 0) {
    this.composer.setPixelRatio(pixelRatio);
    this.composer.setSize(w, h);
    this.taaPass.setDisplay(displayRatio > pixelRatio ? Math.round(w * displayRatio) : 0, displayRatio > pixelRatio ? Math.round(h * displayRatio) : 0);
    const W = Math.round(w * pixelRatio), H = Math.round(h * pixelRatio);
    this.firefly.uniforms.uTexel.value.set(1 / W, 1 / H);
    this.fxaa.material.uniforms.resolution.value.set(1 / W, 1 / H);
    this.grade.material.uniforms.uAspect.value = W / Math.max(1, H);
    this.vfog?.setSize(W, H);
  }

  /** Graphics › Volumetric fog (ui/settings.js graphics.volumetricFog): off turns the volume off on every tier. */
  setVolumetricFog(on) {
    this.vfogUserOff = !on;
    if (this.lastConfig) this.configure(this.lastConfig);
  }

  render() {
    // (WP-SSR2: the blended surfaces' own trace, drawn within the scene's draw, takes this frame's projection first)
    if (this.ssrOn) this.ssr?.beforeScene?.(this.camera);
    this.composer.render();
  }

  /** The TAA given up (a pass threw, a program did not link, a black frame): the tier's SMAA/FXAA from now; warned once. */
  taaFail(reason) {
    if (this.taaBroken) return;
    this.taaBroken = String(reason || 'failed');
    this.taaWarned = true;
    console.warn(`[post] TAA off, back to SMAA/FXAA: ${this.taaBroken}`);
    velocityWrites(false);
    if (this.lastConfig) this.configure(this.lastConfig);
    try {
      this.onTaaFail?.(this.taaBroken);
    } catch {
      // (the view's canvas: as it is)
    }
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
    // (and a pass's full-screen quad's: the media's march (render/media.js) was left out, compiled at once the first
    // time the media came on, 0.8 s on D3D on the Fantasy isle's crossing into the island; PLAN3 GF)
    const grab = (v) => (v?.isMaterial ? mats.add(v) : Array.isArray(v) ? v.forEach(grab) : v?.isFullScreenQuad || (v && typeof v === 'object' && !v.isObject3D && v.material?.isMaterial) ? mats.add(v.material) : null);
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
    this.preMats = mats;
    return mats.size;
  }

  /** Whether the passes' programs started by precompile are all compiled (no precompile: true). */
  programsReady() {
    if (!this.preMats?.size) return true;
    const P = this.renderer.properties;
    for (const m of this.preMats) {
      const prog = P.get(m)?.currentProgram;
      if (prog && !prog.isReady()) return false;
      this.preMats.delete(m);
    }
    return true;
  }
}

/** The firefly guard's cap: the most luminance a pixel of the frame keeps (linear HDR; white is ~1, ACES is white by ~10). */
export const FIREFLY_CAP = 64;
/** A pixel brighter than this × its brightest neighbour (and over FIREFLY_FLOOR) is a lone firefly: pulled down to it. */
export const FIREFLY_SPECKLE = 4;
/** (the luminance a lone bright pixel keeps whatever its neighbours: a glint on the water stays a white point) */
export const FIREFLY_FLOOR = 3;

const lumOf = (c) => 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
/** A colour made safe (the shader's guardSafe): not a number gives black, +Inf the largest, then its luminance capped (its hue kept). */
export function fireflySafe(c, cap = FIREFLY_CAP) {
  if (c.some((v) => Number.isNaN(v))) return [0, 0, 0];
  const o = c.map((v) => Math.min(6e4, Math.max(0, v)));
  const l = lumOf(o);
  return l > cap ? o.map((v) => (v * cap) / l) : o;
}
/**
 * The guard on one pixel (the FIREFLY pass, mirrored for the tests): c its colour, nbrs its four
 * neighbours'. Made safe and capped; with speckle > 0, a pixel far over all of its neighbours
 * (a NaN's or a lone hot sample's) brought down to speckle × the brightest of them (not under the floor).
 */
export function fireflyGuard(c, nbrs = [], { cap = FIREFLY_CAP, speckle = FIREFLY_SPECKLE, floor = FIREFLY_FLOOR } = {}) {
  let o = fireflySafe(c, cap);
  if (speckle > 0 && nbrs.length) {
    const n = Math.max(...nbrs.map((q) => lumOf(fireflySafe(q, cap))));
    const lim = Math.max(n * speckle, floor);
    const l = lumOf(o);
    if (l > lim) o = o.map((v) => (v * lim) / l);
  }
  return o;
}

/** The firefly guard (before the bloom): NaN to black, +Inf and the hottest capped, lone hot pixels pulled down. */
export const FIREFLY = {
  uniforms: {
    tDiffuse: { value: null },
    uTexel: { value: new THREE.Vector2(1 / 1024, 1 / 1024) },
    uCap: { value: FIREFLY_CAP },
    uSpeckle: { value: FIREFLY_SPECKLE },
    uFloor: { value: FIREFLY_FLOOR },
  },
  vertexShader: /* glsl */ `
varying vec2 vUv;
void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
  fragmentShader: /* glsl */ `
uniform sampler2D tDiffuse;
uniform vec2 uTexel;
uniform float uCap, uSpeckle, uFloor;
varying vec2 vUv;
float gLum(vec3 c) { return dot(c, vec3(0.2126, 0.7152, 0.0722)); }
vec3 guardSafe(vec3 c) {
  // (by the bits: D3D's compiler takes a float to be never NaN and folds the usual NaN tests away)
  uvec3 b = floatBitsToUint(c);
  bvec3 special = equal(b & uvec3(0x7f800000u), uvec3(0x7f800000u));
  bvec3 frac = notEqual(b & uvec3(0x007fffffu), uvec3(0u));
  if (any(bvec3(special.x && frac.x, special.y && frac.y, special.z && frac.z))) return vec3(0.0);
  c = mix(clamp(c, vec3(0.0), vec3(6.0e4)), vec3(6.0e4), vec3(special));
  float l = gLum(c);
  return l > uCap ? c * (uCap / l) : c;
}
void main() {
  vec4 s = texture2D(tDiffuse, vUv);
  vec3 c = guardSafe(s.rgb);
  if (uSpeckle > 0.0) {
    float n = max(max(gLum(guardSafe(texture2D(tDiffuse, vUv + vec2(uTexel.x, 0.0)).rgb)), gLum(guardSafe(texture2D(tDiffuse, vUv - vec2(uTexel.x, 0.0)).rgb))),
                  max(gLum(guardSafe(texture2D(tDiffuse, vUv + vec2(0.0, uTexel.y)).rgb)), gLum(guardSafe(texture2D(tDiffuse, vUv - vec2(0.0, uTexel.y)).rgb))));
    float lim = max(n * uSpeckle, uFloor);
    float l = gLum(c);
    if (l > lim) c *= lim / l;
  }
  float a = (floatBitsToUint(s.a) & 0x7f800000u) == 0x7f800000u ? 1.0 : clamp(s.a, 0.0, 1.0);
  gl_FragColor = vec4(c, a);
}`,
};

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
    // (the overlay's velocity, its reactive mask, with the TAA on: render/velocity.js velocityWrites)
    velocityWrites(P.taaOn);
    try {
      renderer.setRenderTarget(readBuffer);
      // (after the AO the target's velocity is an older frame's: zeroed, so it holds the overlay's reactive alone; render/taa.js MotionPass)
      if (this.late) clearVelocity(renderer);
      renderer.render(P.overlayScene, P.camera);
    } finally {
      velocityWrites(false);
    }
    renderer.autoClear = auto;
    for (const m of mats) m.depthTest = true;
  }
}

/** The grade, in display space (after tone mapping). */
/**
 * The senses pass (PLAN3 DF; render/bodyHarmFx.js sets it each frame, on only while it has work):
 *  - **the unseen** (ai/magic.js invisibility): up to 4 men, each a capsule on the screen (feet uCapA,
 *    head uCapB, half width uCapW): inside it the picture behind is bent by a flowing noise (the
 *    light refracted round him: uCapK his shimmer, ~0.1 still, 1 moving fast), a faint bright edge
 *    where it bends most;
 *  - **your senses** (sim/senses.js): blinded (uBlind: white, the picture coming back blurred), dust
 *    (uDust: a sandy haze, blurred, the colours lost), dizzy (uDizzy: the picture doubled and drifting).
 */
const SENSES = {
  uniforms: {
    tDiffuse: { value: null },
    uTime: { value: 0 },
    uAspect: { value: 1 },
    uN: { value: 0 },
    uCapA: { value: [new THREE.Vector2(), new THREE.Vector2(), new THREE.Vector2(), new THREE.Vector2()] },
    uCapB: { value: [new THREE.Vector2(), new THREE.Vector2(), new THREE.Vector2(), new THREE.Vector2()] },
    uCapW: { value: [0, 0, 0, 0] },
    uCapK: { value: [0, 0, 0, 0] },
    uBlind: { value: 0 },
    uDust: { value: 0 },
    uDizzy: { value: 0 },
  },
  vertexShader: /* glsl */ `
    varying vec2 vUv;
    void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
  fragmentShader: /* glsl */ `
    uniform sampler2D tDiffuse; uniform float uTime; uniform float uAspect; uniform int uN;
    uniform vec2 uCapA[4]; uniform vec2 uCapB[4]; uniform float uCapW[4]; uniform float uCapK[4];
    uniform float uBlind; uniform float uDust; uniform float uDizzy;
    varying vec2 vUv;
    float h(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
    float n(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
      return mix(mix(h(i), h(i + vec2(1, 0)), f.x), mix(h(i + vec2(0, 1)), h(i + vec2(1, 1)), f.x), f.y); }
    vec3 blur(vec2 uv, float r) {
      vec3 s = texture2D(tDiffuse, uv).rgb * 0.2;
      for (int k = 0; k < 8; k++) { float a = float(k) * 0.785398; s += texture2D(tDiffuse, uv + vec2(cos(a), sin(a) * uAspect) * r).rgb * 0.1; }
      return s;
    }
    void main() {
      vec2 uv = vUv;
      float edge = 0.0;
      // the unseen: the light bent round each of them
      for (int i = 0; i < 4; i++) {
        if (i >= uN) break;
        vec2 a = uCapA[i], b = uCapB[i];
        vec2 p = vec2(uv.x * uAspect, uv.y), A = vec2(a.x * uAspect, a.y), B = vec2(b.x * uAspect, b.y);
        vec2 ab = B - A;
        float t = clamp(dot(p - A, ab) / max(1e-6, dot(ab, ab)), 0.0, 1.0);
        float d = length(p - A - ab * t) / max(1e-4, uCapW[i] * uAspect);
        // (a man's shape, roughly: narrower at the head and the feet)
        d /= 0.55 + 0.45 * sin(3.14159 * clamp(t * 1.1, 0.0, 1.0));
        float m = 1.0 - smoothstep(0.55, 1.0, d);
        if (m <= 0.0) continue;
        vec2 q = (p - A) / max(1e-4, uCapW[i] * uAspect) * 3.0;
        vec2 wv = vec2(n(q + vec2(uTime * 1.7, 0.0)), n(q + vec2(0.0, -uTime * 2.1) + 4.3)) - 0.5;
        uv += wv * m * uCapK[i] * uCapW[i] * 1.1;
        edge += m * (1.0 - m) * 4.0 * uCapK[i];
      }
      vec3 c;
      float bl = max(uDust * 0.006, uBlind * 0.012);
      if (uDizzy > 0.001) {
        vec2 o = vec2(sin(uTime * 0.9), cos(uTime * 0.7)) * uDizzy * 0.02;
        c = mix(texture2D(tDiffuse, uv + o * 0.3).rgb, texture2D(tDiffuse, uv + o).rgb, 0.45 * min(1.0, uDizzy * 1.5));
      } else c = bl > 0.0005 ? blur(uv, bl) : texture2D(tDiffuse, uv).rgb;
      if (uDizzy > 0.001 && bl > 0.0005) c = mix(c, blur(uv, bl), 0.6);
      c += vec3(0.1) * edge;
      // dust: a sandy haze, the colours flattened
      float g = dot(c, vec3(0.299, 0.587, 0.114));
      c = mix(c, mix(vec3(g), vec3(0.62, 0.52, 0.38) * (0.6 + 0.5 * g), 0.6), clamp(uDust * 0.45, 0.0, 0.6));
      // blinded: the picture washed out and blurred (the white itself: player/walk.js's visor overlay)
      c = c * (1.0 - 0.3 * uBlind) + vec3(0.3) * uBlind;
      gl_FragColor = vec4(c, 1.0);
    }`,
};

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

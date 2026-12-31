import { RenderPipeline, Vector2, Vector3, UnsignedByteType } from 'three/webgpu';
import { pass, renderOutput, uniform, uint, uvec3, select, floatBitsToUint, uv, vec2, vec3, vec4, float, luminance, mix, clamp, smoothstep, max, min, length, mrt, output, velocity, normalView, metalness, roughness, diffuseColor, directionToColor, colorToDirection, sample, screenUV, getViewPosition, cameraProjectionMatrixInverse, normalize, dot, convertToTexture } from 'three/tsl';
import { bloom } from 'three/addons/tsl/display/BloomNode.js';
import { fxaa } from 'three/addons/tsl/display/FXAANode.js';
import TRAANode from 'three/addons/tsl/display/TRAANode.js';
import { ssr } from 'three/addons/tsl/display/SSRNode.js';
import { ao as gtao } from 'three/addons/tsl/display/GTAONode.js';
import RULES from '../files/rules/gpuPath.json' with { type: 'json' };
import SSR_RULES from '../files/rules/ssr.json' with { type: 'json' };
import { FIREFLY_CAP, BLOOM_CLAMP } from './post.js';
import { vfogConfig } from './froxelFog.js';
import { soConfig } from './specularOcclusion.js';
import { fogUniforms, setFogUniforms, fogMarchNode, soNode } from './tslFog.js';
// (WP-SKIN8: the skin's separable SSS on this path, its own module: render/tslSkinSSS.js)
import { SSS_OUTPUT, sssTaps, withSkinOutput, skinSSSNode } from './tslSkinSSS.js';
// (WP-PORTRAIT: the depth of field, off unless the link asks: render/tslDof.js, render/depthOfField.js)
import { dofUniforms, setDofUniforms, thinLensDof } from './tslDof.js';
import { parseDofParams, dofSettings, DOF_RULES } from './depthOfField.js';

/**
 * The frame's post-processing on the WebGPU path (FEAT-332, AAA roadmap A15 stage 1): render/post.js's chain on three's
 * node pipeline (RenderPipeline and pass nodes), in its order:
 *
 *   scene     pass(scene, camera): drawn into a half-float target (linear HDR); with TAA, the velocity as its second
 *             output (three's velocity node: the skinning's previous bones and each object's previous matrix); every
 *             material in it writes every output (WP-GPUWORLD: render/tslFx.js's ports by outputNode, the hidden stand-ins
 *             not drawn: tslMaterials.js), single-sampled where its depth is read (passPlan)
 *   sss       (WP-SKIN8, AAA-2) the skin's separable SSS where the tier's figureLadder has a kernel (high, ultra):
 *             render/tslSkinSSS.js, the scene's pass given the skin's specular and mask as one more output
 *   so        (AAA-24, WP-FOG) specular occlusion where the tier has it (volumetricFog.json specOcc; high, ultra) and the
 *             TAA is on: three's GTAONode over the scene's depth and view normal, the frame × Lagarde's so on its specular
 *             share (the metalness, a dielectric's Fresnel: render/tslFog.js soNode), the SSR's reflection with it; the
 *             AO's diffuse darkening still postLeft's
 *   vfog      (AAA-24, WP-FOG) the volumetric fog, a march a pixel (render/tslFog.js fogMarchNode: WebGL's medium, phase
 *             and lamps, no shadow map yet), before the TAA (its jitter resolved by it); medium and up, Graphics ›
 *             Volumetric fog
 *   dof       (WP-PORTRAIT) the thin lens's depth of field through three's DepthOfFieldNode (render/tslDof.js), before the TAA;
 *             off unless the link asks (&dof=1, &fstop=, &focus=: render/depthOfField.js parseDofParams) and the tier has it
 *   taa       three's TRAANode (FEAT-339): the jitter on the camera (its view offset), the history by the velocity and the
 *             depth, the neighbourhood's clip; where the tier has TAA (render/quality.js taa.on; not upscaled on this path:
 *             gpuPath.json postLeft)
 *   ssr       (WP-SSR, AAA-14) three's SSRNode over the scene's colour, depth, view normal and metalness/roughness (the
 *             scene pass's MRT outputs), added to the colour before the TAA, at ssr.json webgpu's resolutionScale;
 *             where the tier's ssr is on and the TAA is (stochastic: its GGX rays resolved by TRAA). The water's mask
 *             (WebGL's SSR_SKIP) is not on this path: the node reflects the water's surface too. (WP-SSRNAN: r187's
 *             node gives the reflection already weighted, its alpha the ray's length in m, 1e4 for a miss: not a blend
 *             factor; blendColor over it made every pixel under the horizon base × (1 − 1e4), black. Now ssrComposite:
 *             the colour + the reflection × the roughness fade, its input and output made finite: finiteColor)
 *   guard     the firefly guard (post.js FIREFLY's guardSafe, ported whole by WP-GPUWORLD3: guardSafe below): a channel
 *             that is not a number makes the pixel black, +Inf and anything over gpuPath.json post.guardMax the largest,
 *             then (where the tier has the guard) its luminance capped at FIREFLY_CAP, its hue kept; the "safe" part on
 *             every tier, before the bloom (one NaN or Inf through the bloom's smallest mips spread over the whole frame:
 *             the harbour's sparkling red haze, the half-float scene target's overflow of a glossy metal's sun peak)
 *   bloom     three's BloomNode over the part above the threshold (post.js softBloom's soft knee and BLOOM_CLAMP,
 *             worked out here: the node is given what is over, threshold 0); strength and radius: gpuPath.json post
 *   output    tone mapping (the renderer's curve: ACES filmic, AgX or PBR Neutral, render/toneCurve.js; its exposure) and
 *             sRGB: renderOutput, given the curve the renderer has when the chain is built (toneChanged builds it again)
 *   grade     post.js GRADE: the night's rods, split toning, contrast, saturation, the vignette (uNight by the view)
 *   aa        FXAA's node (for 'smaa' too on this path; none under TAA)
 *
 * Left (gpuPath.json postLeft): GTAO, the overlay before the bloom, the media pass, the guard's lone-pixel test, SMAA,
 * the senses. The same surface as PostFX where the view reads it (configure, setSize, render, grade's uNight,
 * programsReady, precompile); `free()` to let it go (not dispose: render/rendererSet.js would take it for a renderer).
 */
/**
 * The scene pass for a chain's options (pure, WP-GPUWORLD): names, its MRT outputs in order; samples, 0 where a node
 * reads its depth (TRAA copies it into a single-sampled history: a multisampled depth cannot be copied there), null
 * for the renderer's own (its MSAA); key, a new pass when it changes.
 */
export function passPlan(o) {
  const names = ['output'];
  if (o.taa) names.push('velocity');
  if (o.ssr || o.so) names.push('normal', 'metalrough');
  // (WP-SKIN8: the skin's specular and mask for its SSS, render/tslSkinSSS.js; its depth read too)
  if (o.sss) names.push(SSS_OUTPUT);
  // (?gpuPost=show:albedo or show:rm: each material's albedo, or its roughness and metalness, as one more output)
  if (o.dbg) names.push('dbg');
  const samples = o.taa || o.ssr || o.so || o.vfog || o.sss || o.dof ? 0 : null;
  return { names, samples, key: `${names.join(',')}|${samples}` };
}

/** The bisecting switch's names (WP-GPUWORLD3): what `?gpuPost=` may turn off, and what it may show in place of the frame. */
export const POST_DEBUG = { off: ['taa', 'ssr', 'so', 'vfog', 'bloom', 'firefly', 'grade', 'preguard', 'soview'], show: ['output', 'normal', 'metalrough', 'velocity', 'ssr', 'ao', 'albedo', 'rm', 'so'] };
/**
 * `?gpuPost=` read (pure; WP-GPUWORLD3): comma-separated, `-ssr` turns that effect off whatever the tier, `show:normal`
 * draws one of the scene pass's outputs (or the SSR's, the AO's) as the frame, untouched by the rest. For bisecting a
 * look that only the higher tiers break, in one shot each. → { off: Set, show: string | null }.
 */
export function postDebug(search = '') {
  const v = new URLSearchParams(search).get('gpuPost') ?? '';
  const off = new Set(), out = { off, show: null };
  for (const t of v.split(',').map((x) => x.trim()).filter(Boolean)) {
    if (t.startsWith('-') && POST_DEBUG.off.includes(t.slice(1))) off.add(t.slice(1));
    else if (t.startsWith('show:') && POST_DEBUG.show.includes(t.slice(5))) out.show = t.slice(5);
  }
  return out;
}

const EXP_BITS = 0x7f800000, FRAC_BITS = 0x007fffff;
/**
 * post.js FIREFLY's guardSafe in TSL (WP-GPUWORLD3): c a vec3 node; cap the luminance kept (null: not capped). Tested by
 * the bits, as the GLSL (WGSL, like D3D's compiler, may take a float to be never NaN and fold c != c away): a NaN channel
 * makes the pixel black; +Inf, -Inf and the rest clamped to [0, gpuPath.json post.guardMax]; then the luminance capped.
 */
export function guardSafe(c, cap = FIREFLY_CAP) {
  const EXP = uint(EXP_BITS), FRAC = uint(FRAC_BITS), ZERO = uint(0);
  const top = float(RULES.post.guardMax);
  const ch = ['x', 'y', 'z'].map((k) => {
    const b = floatBitsToUint(c[k]);
    const special = b.bitAnd(EXP).equal(EXP);
    return { special, nan: special.and(b.bitAnd(FRAC).notEqual(ZERO)) };
  });
  const nan = ch[0].nan.or(ch[1].nan).or(ch[2].nan);
  // (+Inf the largest, -Inf none: the clamp alone would leave a NaN where the compiler folds it)
  const sp = vec3(...ch.map((q, i) => select(q.special.and(c[['x', 'y', 'z'][i]].greaterThan(0)), float(1), float(0))));
  let o = mix(clamp(c, vec3(0), vec3(top)), vec3(top), sp);
  if (cap != null) {
    const l = luminance(o);
    o = select(l.greaterThan(cap), o.mul(float(cap).div(max(l, 1e-4))), o);
  }
  return select(nan, vec3(0), o);
}

/**
 * A colour clamped to [0, gpuPath.json post.guardMax] (WP-GPUWORLD3): +Inf the largest, -Inf and negatives 0, a NaN what the
 * GPU's max and min make of it (the other operand: 0). Clamp alone, no select (a branch around a texture read is a suspect
 * for the third and fourth passes' black frame: tslFog.js finiteOr). For the frame before the specular occlusion's factor
 * and before the TAA.
 */
export function safeColor(c) {
  const top = float(RULES.post.guardMax);
  return clamp(c, vec3(0), vec3(top));
}

/**
 * A colour made finite, branch-free (WP-SSRNAN): each channel's exponent bits tested (as guardSafe: WGSL, like D3D's
 * compiler, may take a float to be never NaN), and a vector select (WGSL's select(), no if: a texture read may be its
 * input) picks: a NaN 0, +Inf top, -Inf 0, the rest clamped to [0, top] (top: gpuPath.json post.guardMax). For the SSR's
 * input and output, the TAA's input and its history's resolve: one bad pixel never spreads over the frame again.
 */
export function finiteColor(c, top = RULES.post.guardMax) {
  const EXP = uint(EXP_BITS);
  const v = vec3(c);
  const T = vec3(float(top));
  const special = uvec3(...['x', 'y', 'z'].map((k) => floatBitsToUint(v[k]).bitAnd(EXP))).equal(uvec3(EXP, EXP, EXP));
  return select(special, select(v.greaterThan(vec3(0)), T, vec3(0)), clamp(v, vec3(0), T));
}

/** finiteColor's rule in JS (pure; the tests): [r, g, b] → each channel finite in [0, top]. */
export function finiteRGB(c, top = RULES.post.guardMax) {
  return c.map((x) => (Number.isNaN(x) ? 0 : x === Infinity ? top : x === -Infinity ? 0 : Math.min(top, Math.max(0, x))));
}

/**
 * The SSR's share of a pixel (WP-SSRNAN; pure numbers, the shader's ssrComposite): three r187's SSRNode writes the
 * reflection already weighted by its GGX sample (the Fresnel, the geometry), 0 where the ray missed (no environment given
 * to it), and the ray's length in its alpha; it is added to the colour, faded out by the roughness from ssr.json
 * rough.fadeFrom to the tier's maxRough (as WebGL's trace), × ssr.json webgpu.intensity. → the factor on the reflection.
 */
export function ssrFade(rough, maxRough, R = SSR_RULES) {
  const a = R.rough.fadeFrom, b = Math.max(maxRough, a + 1e-3);
  const t = Math.min(1, Math.max(0, (rough - a) / (b - a)));
  return (1 - t * t * (3 - 2 * t)) * (R.webgpu.intensity ?? 1);
}

/** ssrFade in TSL: the frame (vec4) + the SSR node's reflection (finite) × the fade by the pixel's roughness. */
export function ssrComposite(base, refl, rough, maxRough, R = SSR_RULES) {
  const a = R.rough.fadeFrom, b = Math.max(maxRough, a + 1e-3);
  const k = float(1).sub(smoothstep(a, b, clamp(rough, 0, 1))).mul(R.webgpu.intensity ?? 1);
  return vec4(base.rgb.add(finiteColor(refl).mul(k)), base.a);
}

/**
 * Three's TRAANode with its resolve made finite (WP-SSRNAN): the resolve is copied into the history, which feeds every
 * next frame, so a NaN there (a bad velocity, an Inf × 0 in its flicker weights) stayed and spread over the screen.
 */
export class FiniteTRAANode extends TRAANode {
  setup(builder) {
    const out = super.setup(builder);
    const r = this._resolveMaterial?.colorNode;
    if (r) this._resolveMaterial.colorNode = vec4(finiteColor(r.rgb), 1);
    return out;
  }
}
/** As three's traa(), the finite one. */
export const finiteTraa = (beauty, depth, vel, camera) => new FiniteTRAANode(convertToTexture(beauty), depth, vel, camera);

export const GRADE_DEFAULTS ={ contrast: 1.06, saturation: 1.08, warm: [1.02, 1.0, 0.97], cool: [0.97, 0.99, 1.03], vignette: 0.22 };

export class NodePost {
  constructor(renderer, scene, camera) {
    this.renderer = renderer;
    this.scene = scene;
    this.camera = camera;
    this.pipeline = new RenderPipeline(renderer);
    // (tone mapping and sRGB in the graph, before the grade: post.js has OutputPass before GRADE)
    this.pipeline.outputColorTransform = false;
    // (the scene's pass: made by graph() for its outputs and samples, passPlan)
    this.scenePass = null;
    this.passKey = '';
    const G = GRADE_DEFAULTS;
    this.U = {
      uNight: uniform(0),
      uContrast: uniform(G.contrast),
      uSaturation: uniform(G.saturation),
      uWarm: uniform(new Vector3(...G.warm)),
      uCool: uniform(new Vector3(...G.cool)),
      uVignette: uniform(G.vignette),
      uAspect: uniform(16 / 9),
    };
    // (the view sets post.grade.material.uniforms.uNight.value, as on PostFX)
    const U = this.U;
    this.grade = { enabled: true, material: { uniforms: { uNight: { set value(v) { U.uNight.value = v; }, get value() { return U.uNight.value; } } } } };
    // (switches the view flips on PostFX; nothing of theirs on this path)
    this.ao = { enabled: false };
    this.overlayEarly = { enabled: false };
    this.overlayLate = { enabled: false };
    this.groundFog = null;
    this.senses = null;
    this.key = '';
    this.fogU = fogUniforms();
    this.vfogUserOff = false;
    this.vfogOn = false;
    this.soStrength = uniform(0);
    this.debug = postDebug(globalThis.location?.search ?? '');
    this.dofLens = parseDofParams(globalThis.location?.search ?? '');
    if (this.dofLens.on == null) this.dofLens.on = !!DOF_RULES.pages.game;
    this.dofU = dofUniforms();
    this.dofTier = null;
    this.configure({ bloom: true, aa: 'smaa', grade: true, firefly: 2 });
  }

  /** The chain for a tier's options (post.js configure's: bloom, aa, grade, firefly); built again only when they change. */
  configure(p) {
    const D = this.debug ?? postDebug();
    const taa = !!p.taa?.on && !p.taaOff && !D.off.has('taa');
    // (WP-SSR: three's SSRNode where the tier has it and the TAA is on, as on the WebGL path: render/ssr.js ssrConfig)
    const ssrOn = !!p.ssr?.on && taa && !p.ssrOff && !D.off.has('ssr');
    // (AAA-24: the volumetric fog by the tier and the settings; the specular occlusion where the tier has it, with the TAA)
    this.lastConfig = p;
    const V = vfogConfig(p.vfog, { off: !!p.vfogOff || this.vfogUserOff || D.off.has('vfog') });
    this.vfogOn = V.on;
    const so = soConfig(p.specOcc, { ao: taa && !D.off.has('so') });
    this.soStrength.value = so.strength;
    const o = { bloom: !!p.bloom && !D.off.has('bloom'), aa: !taa && (p.aa === 'smaa' || p.aa === 'fxaa') ? 'fxaa' : 'none', grade: p.grade !== false && !D.off.has('grade'), firefly: (p.firefly ?? 2) > 0 && !D.off.has('firefly'), taa, dbg: D.show === 'albedo' || D.show === 'rm' ? D.show : undefined, ssr: ssrOn ? { maxDist: p.ssr.maxDist, maxRough: p.ssr.maxRough ?? SSR_RULES.tiers.high.maxRough } : null, vfog: V.on ? { steps: V.steps, lights: V.lights, far: V.far } : null, so: so.on, sss: sssTaps(p), dof: !!this.dofLens?.on && !!p.dof?.on };
    const key = JSON.stringify(o);
    if (key === this.key) return;
    this.key = key;
    this.options = o;
    this.dofTier = p.dof ?? null;
    this.grade.enabled = o.grade;
    this.pipeline.outputNode = this.graph(o);
    this.pipeline.needsUpdate = true;
  }

  graph(o) {
    // (TAA: the velocity a second output of the scene's pass, TRAA over the scene's HDR as in three's own example)
    // (WP-SSR: the view normal and the metalness/roughness as two more outputs, 8 bits a channel, where the SSR is on)
    const outs = { output };
    if (o.taa) outs.velocity = velocity;
    if (o.dbg) outs.dbg = o.dbg === 'albedo' ? vec4(diffuseColor.rgb, 1) : vec4(roughness, metalness, 0, 1);
    if (o.ssr || o.so) {
      outs.normal = directionToColor(normalView);
      outs.metalrough = vec2(metalness, roughness);
    }
    // WP-GPUWORLD: a pass keeps every texture it was ever asked for, so the chain built again with fewer outputs (the
    // tier stepped down, the TAA off) left targets no material wrote (an invalid pipeline, MRTNode's missing member);
    // and three's TRAA copies the scene's depth into its single-sampled history, so the pass is not multisampled where
    // its depth is read (TAA, SSR, the specular occlusion, the fog: their own AA, or FXAA's). A new pass when either
    // changes (passPlan).
    const plan = passPlan(o);
    if (plan.key !== this.passKey) {
      this.scenePass?.dispose?.();
      this.scenePass = pass(this.scene, this.camera, plan.samples === null ? undefined : { samples: plan.samples });
      this.passKey = plan.key;
    }
    // (WP-SKIN8: the skin's output added where its SSS is on: render/tslSkinSSS.js withSkinOutput)
    this.scenePass.setMRT(o.sss ? withSkinOutput(outs) : Object.keys(outs).length > 1 ? mrt(outs) : null);
    const S = this.scenePass;
    let base = S.getTextureNode('output');
    // WP-SKIN8 (AAA-2): the skin's separable SSS first, after the scene and before anything else of the chain (as WebGL's)
    this.sssCam ??= { camera: this.camera };
    if (o.sss) base = skinSSSNode(base, S.getTextureNode('depth'), S.getTextureNode(SSS_OUTPUT), this.sssCam, o.sss, { texture: !!o.ssr });
    const raw = base;
    // (the guards before the occlusion's factor and the TAA: ?gpuPost=-preguard leaves them out, for bisecting)
    const pre = !this.debug?.off?.has('preguard');
    this.ssrNode = null;
    this.aoNode = null;
    this.soFactor = null;
    if (o.ssr || o.so) for (const k of ['normal', 'metalrough']) S.getTexture(k).type = UnsignedByteType;
    // (?gpuPost=show: of the scene pass's own outputs: drawn straight from the pass, before any effect or guard is built)
    const show = this.debug?.show;
    const has = (k) => passPlan(o).names.includes(k);
    const early =
      show === 'output' ? raw.rgb
      : show === 'velocity' && has('velocity') ? vec3(S.getTextureNode('velocity').xy.mul(50).add(0.5), 0)
      : (show === 'normal' || show === 'metalrough') && has(show) ? vec3(S.getTextureNode(show).rgb)
      : (show === 'albedo' || show === 'rm') && has('dbg') ? vec3(S.getTextureNode('dbg').rgb)
      : null;
    if (early) return vec4(early, 1);
    if (o.ssr) {
      const nTex = S.getTextureNode('normal');
      const mr = S.getTextureNode('metalrough');
      const N = sample((u) => colorToDirection(nTex.sample(u)));
      const W = SSR_RULES.webgpu;
      // (WP-SSRNAN: what its rays find made finite first: a sun peak over the half-float target's largest is +Inf, and the
      // node's luminance cap made it Inf × 0, NaN)
      const src = base;
      const col = sample((u) => vec4(finiteColor(src.sample(u).rgb), 1));
      const node = ssr(col, S.getTextureNode('depth'), N, { metalnessNode: mr.r, roughnessNode: mr.g, reflectNonMetals: true, stochastic: true, camera: this.camera });
      node.resolutionScale = W.resolutionScale;
      node.quality.value = W.quality;
      node.maxDistance.value = o.ssr.maxDist || W.maxDistance;
      node.thickness.value = W.thickness;
      this.ssrNode = node;
      // (WP-SSRNAN: added, not blendColor: the node's alpha is the ray's length, 1e4 for a miss, not a coverage)
      base = ssrComposite(base, node.rgb, mr.sample(screenUV).g, o.ssr.maxRough);
    }
    // AAA-24: the specular occlusion (three's GTAO; its diffuse darkening left), the SSR's reflection under it too
    if (o.so) {
      const nTex = S.getTextureNode('normal');
      const mr = S.getTextureNode('metalrough');
      const depth = S.getTextureNode('depth');
      const aoNode = gtao(depth, sample((u) => colorToDirection(nTex.sample(u))), this.camera);
      aoNode.resolutionScale = 0.5;
      this.aoNode = aoNode;
      // (WP-GPUWORLD3, the harbour's sparkles, gone with ?gpuPost=-so: the view ray by the scene camera's own inverse
      // projection, as three's GTAO and SSR take it (this graph is drawn on a quad of its own, whose camera
      // cameraProjectionMatrixInverse would be); the normal unit; the factor in [0, 1] whatever comes in (tslFog.js soNode);
      // and the frame made safe before it is multiplied: a sun peak over the half-float target's largest is +Inf, and
      // Inf × a factor of 0 (a metal's grazing edge in its occlusion) NaN, which the TAA's history kept and spread)
      // (?gpuPost=-soview: the second pass's cameraProjectionMatrixInverse again, for bisecting)
      this.soProjInv = this.debug?.off?.has('soview') ? cameraProjectionMatrixInverse : uniform(this.camera.projectionMatrixInverse);
      const N = normalize(colorToDirection(nTex.sample(screenUV)));
      const V = normalize(getViewPosition(screenUV, depth.sample(screenUV).r, this.soProjInv).negate());
      const f = soNode(dot(N, V), aoNode.getTextureNode().sample(screenUV).r, mr.sample(screenUV).g, mr.sample(screenUV).r, this.soStrength);
      this.soFactor = f;
      base = vec4((pre ? safeColor(base.rgb) : base.rgb).mul(f), base.a);
    }
    // AAA-24: the volumetric fog over the frame and its reflections, before the TAA (render/tslFog.js)
    this.fogNode = null;
    if (o.vfog) {
      this.fogU.far.value = o.vfog.far;
      this.fogNode = fogMarchNode(base, S.getTextureNode('depth'), this.fogU, { steps: o.vfog.steps, lights: o.vfog.lights });
      base = this.fogNode;
    }
    // WP-PORTRAIT: the depth of field, in the HDR before the TAA (render/tslDof.js; its settings each frame: render())
    if (o.dof) base = thinLensDof(base, S, this.dofU);
    // (the TAA's input made safe too: its history feeds itself, so one NaN or Inf pixel stays and spreads, frame on frame;
    // the guard after it is too late for the history: WP-GPUWORLD3; WP-SSRNAN: by the bits, a NaN 0 whatever the compiler
    // makes of min and max, and the resolve that becomes the history made finite too: finiteTraa)
    if (o.taa && pre) base = vec4(finiteColor(base.rgb), base.a);
    let c = o.taa ? finiteTraa(base, S.getTextureNode('depth'), S.getTextureNode('velocity'), this.camera).rgb : base.rgb;
    // the guard: not a number black, +Inf the largest, the luminance capped where the tier has it (post.js FIREFLY's
    // guardSafe; the bare cap before made an Inf channel NaN, Inf × 0, and the bloom spread it over the frame: WP-GPUWORLD3)
    c = guardSafe(c, o.firefly ? FIREFLY_CAP : null);
    // (?gpuPost=show:…: one of the inputs drawn as the frame, for bisecting: postDebug)
    if (show) {
      const pick =
        show === 'ssr' && this.ssrNode ? this.ssrNode.rgb
        : show === 'ao' && this.aoNode ? vec3(this.aoNode.getTextureNode().r)
        : show === 'so' && this.soFactor ? vec3(this.soFactor)
        : null;
      if (pick) return vec4(pick, 1);
    }
    if (o.bloom) {
      // the bright pass as post.js softBloom: the soft knee over the threshold, each pixel's share clamped
      const B = RULES.post.bloom;
      const v = luminance(c);
      const t = float(B.threshold), k = max(t.mul(0.5), 1e-4);
      const soft0 = clamp(v.sub(t).add(k), 0.0, k.mul(2));
      const soft = soft0.mul(soft0).div(k.mul(4));
      const over = max(soft, v.sub(t));
      const bright = c.mul(min(over, BLOOM_CLAMP).div(max(v, 1e-4)));
      c = c.add(bloom(vec4(bright, 1), B.strength, B.radius, 0).rgb);
    }
    let out = renderOutput(vec4(c, 1), this.renderer.toneMapping, this.renderer.outputColorSpace);
    if (o.grade) out = vec4(this.gradeNode(out.rgb), 1);
    if (o.aa === 'fxaa') out = fxaa(out);
    return out;
  }

  /** The frame's medium and light for the fog (render/view.js updateVolumetricFog: froxelFog.js setScene's inputs). */
  setFog(o) {
    if (!this.vfogOn) return;
    setFogUniforms(this.fogU, { ...o, lights: this.options?.vfog?.lights ?? 0 });
  }

  /** Graphics › Volumetric fog: off turns it off on every tier. */
  setVolumetricFog(on) {
    this.vfogUserOff = !on;
    if (this.lastConfig) this.configure(this.lastConfig);
  }

  /** The renderer's tone curve changed (render/view.js applyTone, FEAT-371): the chain built again with it. */
  toneChanged() {
    if (!this.options) return;
    this.pipeline.outputNode = this.graph(this.options);
    this.pipeline.needsUpdate = true;
  }

  /** post.js GRADE on the tone-mapped picture. */
  gradeNode(col0) {
    const U = this.U;
    const W = vec3(0.2126, 0.7152, 0.0722);
    let col = col0;
    let l = col.dot(W);
    const rods = U.uNight.mul(float(1).sub(smoothstep(0.04, 0.3, l)));
    col = mix(col, vec3(l).mul(vec3(0.8, 0.93, 1.22)), rods.mul(0.75));
    const contrast = mix(U.uContrast, 1.0, U.uNight);
    col = col.mul(mix(U.uCool, U.uWarm, smoothstep(0.15, 0.75, l)));
    col = clamp(col.sub(0.5).mul(contrast).add(0.5), 0.0, 1.0);
    col = mix(col, col.mul(col).mul(col.mul(-2).add(3)), 0.15);
    l = col.dot(W);
    col = mix(vec3(l), col, U.uSaturation);
    const d = uv().sub(0.5).mul(vec2(U.uAspect, 1));
    col = col.mul(float(1).sub(U.uVignette.mul(smoothstep(0.35, 1.05, length(d)))));
    return clamp(col, 0.0, 1.0);
  }

  setSize(w, h) {
    this.U.uAspect.value = Math.max(1, w) / Math.max(1, h);
  }

  render() {
    // (WP-PORTRAIT: the lens's blur by this frame's camera and size; the middle of the picture or &focus=<m>)
    if (this.options?.dof) {
      const sz = this.renderer.getDrawingBufferSize?.((this._dofSize ??= new Vector2())) ?? null;
      const L = this.dofLens;
      const s = dofSettings({ lens: L, camera: this.camera, widthPx: sz?.x ?? 1920, tier: this.dofTier, focus: L.focus === 'auto' ? null : L.focus });
      // (the blur under a pixel this frame: no blur, the node kept)
      setDofUniforms(this.dofU, s.on ? s : { focus: 1, cocScale: 0, maxCoc: 1 }, this.camera);
    }
    this.pipeline.render();
  }

  /** (no programs polled on this path) */
  programsReady() {
    return true;
  }
  precompile() {
    return 0;
  }

  free() {
    this.pipeline.dispose?.();
    this.scenePass?.dispose?.();
  }
}

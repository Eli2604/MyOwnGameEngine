import { RenderPipeline, Vector3, UnsignedByteType } from 'three/webgpu';
import { pass, renderOutput, uniform, uv, vec2, vec3, vec4, float, luminance, mix, clamp, smoothstep, max, min, length, mrt, output, velocity, normalView, metalness, roughness, directionToColor, colorToDirection, sample, blendColor } from 'three/tsl';
import { bloom } from 'three/addons/tsl/display/BloomNode.js';
import { fxaa } from 'three/addons/tsl/display/FXAANode.js';
import { traa } from 'three/addons/tsl/display/TRAANode.js';
import { ssr } from 'three/addons/tsl/display/SSRNode.js';
import RULES from '../files/rules/gpuPath.json' with { type: 'json' };
import SSR_RULES from '../files/rules/ssr.json' with { type: 'json' };
import { FIREFLY_CAP, BLOOM_CLAMP } from './post.js';

/**
 * The frame's post-processing on the WebGPU path (FEAT-332, AAA roadmap A15 stage 1): render/post.js's chain on three's
 * node pipeline (RenderPipeline and pass nodes), in its order:
 *
 *   scene     pass(scene, camera): drawn into a half-float target (linear HDR); with TAA, the velocity as its second
 *             output (three's velocity node: the skinning's previous bones and each object's previous matrix)
 *   taa       three's TRAANode (FEAT-339): the jitter on the camera (its view offset), the history by the velocity and the
 *             depth, the neighbourhood's clip; where the tier has TAA (render/quality.js taa.on; not upscaled on this path:
 *             gpuPath.json postLeft)
 *   ssr       (WP-SSR, AAA-14) three's SSRNode over the scene's colour, depth, view normal and metalness/roughness (the
 *             scene pass's MRT outputs), blended over the colour before the TAA, at ssr.json webgpu's resolutionScale;
 *             where the tier's ssr is on and the TAA is (stochastic: its GGX rays resolved by TRAA). The water's mask
 *             (WebGL's SSR_SKIP) is not on this path: the node reflects the water's surface too
 *   guard     the firefly guard's cap (post.js FIREFLY_CAP: the luminance a pixel keeps, its hue kept)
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
export const GRADE_DEFAULTS = { contrast: 1.06, saturation: 1.08, warm: [1.02, 1.0, 0.97], cool: [0.97, 0.99, 1.03], vignette: 0.22 };

export class NodePost {
  constructor(renderer, scene, camera) {
    this.renderer = renderer;
    this.scene = scene;
    this.camera = camera;
    this.pipeline = new RenderPipeline(renderer);
    // (tone mapping and sRGB in the graph, before the grade: post.js has OutputPass before GRADE)
    this.pipeline.outputColorTransform = false;
    this.scenePass = pass(scene, camera);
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
    this.configure({ bloom: true, aa: 'smaa', grade: true, firefly: 2 });
  }

  /** The chain for a tier's options (post.js configure's: bloom, aa, grade, firefly); built again only when they change. */
  configure(p) {
    const taa = !!p.taa?.on && !p.taaOff;
    // (WP-SSR: three's SSRNode where the tier has it and the TAA is on, as on the WebGL path: render/ssr.js ssrConfig)
    const ssrOn = !!p.ssr?.on && taa && !p.ssrOff;
    const o = { bloom: !!p.bloom, aa: !taa && (p.aa === 'smaa' || p.aa === 'fxaa') ? 'fxaa' : 'none', grade: p.grade !== false, firefly: (p.firefly ?? 2) > 0, taa, ssr: ssrOn ? { maxDist: p.ssr.maxDist } : null };
    const key = JSON.stringify(o);
    if (key === this.key) return;
    this.key = key;
    this.options = o;
    this.grade.enabled = o.grade;
    this.pipeline.outputNode = this.graph(o);
    this.pipeline.needsUpdate = true;
  }

  graph(o) {
    // (TAA: the velocity a second output of the scene's pass, TRAA over the scene's HDR as in three's own example)
    // (WP-SSR: the view normal and the metalness/roughness as two more outputs, 8 bits a channel, where the SSR is on)
    const outs = { output };
    if (o.taa) outs.velocity = velocity;
    if (o.ssr) {
      outs.normal = directionToColor(normalView);
      outs.metalrough = vec2(metalness, roughness);
    }
    this.scenePass.setMRT(Object.keys(outs).length > 1 ? mrt(outs) : null);
    const S = this.scenePass;
    let base = S.getTextureNode('output');
    this.ssrNode = null;
    if (o.ssr) {
      for (const k of ['normal', 'metalrough']) S.getTexture(k).type = UnsignedByteType;
      const nTex = S.getTextureNode('normal');
      const mr = S.getTextureNode('metalrough');
      const N = sample((u) => colorToDirection(nTex.sample(u)));
      const W = SSR_RULES.webgpu;
      const node = ssr(base, S.getTextureNode('depth'), N, { metalnessNode: mr.r, roughnessNode: mr.g, reflectNonMetals: true, stochastic: true, camera: this.camera });
      node.resolutionScale = W.resolutionScale;
      node.quality.value = W.quality;
      node.maxDistance.value = o.ssr.maxDist || W.maxDistance;
      node.thickness.value = W.thickness;
      this.ssrNode = node;
      base = blendColor(base, node);
    }
    let c = o.taa ? traa(base, S.getTextureNode('depth'), S.getTextureNode('velocity'), this.camera).rgb : base.rgb;
    if (o.firefly) {
      const l = luminance(c);
      c = c.mul(min(float(1), float(FIREFLY_CAP).div(max(l, 1e-4))));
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
    this.scenePass.dispose?.();
  }
}

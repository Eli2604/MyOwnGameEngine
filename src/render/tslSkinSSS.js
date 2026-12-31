import { RenderPipeline } from 'three/webgpu';
import { Vector3 } from 'three';
import { Fn, If, float, vec2, vec3, vec4, uniform, screenUV, screenSize, property, rtt, perspectiveDepthToViewZ, select, clamp, min, abs, mix, step, mrt, output, pass, renderOutput } from 'three/tsl';
import SKIN from '../files/rules/skin.json' with { type: 'json' };
import { LIVE } from './quality.js';
import { sssKernel, SSS_NMAX, SSS_CLAMP, sssToneScale } from './skinSSS.js';
// (WP-PORTRAIT: the stage's depth of field after the SSS, render/tslDof.js)
import { dofUniforms, setDofUniforms, thinLensDof } from './tslDof.js';

/**
 * The skin's separable SSS on the WebGPU path (WP-SKIN8, AAA-2; docs/engine/people/hair-and-faces.md "The SSS on WebGPU"):
 * render/skinSSS.js's blur (Jimenez et al. 2015, written from the paper) on three's node chain, the same kernel and the same
 * numbers (skin.json sss), on the tiers whose figureLadder has a kernel (high 17 taps, ultra 25; off on medium, low, lowest).
 *
 *  - the mask and the highlight: the scene's pass gets one more output, SSS_OUTPUT (rgba half float): the figure's skin writes
 *    its specular light (three's totalSpecular: both lobes, the indirect's) and 1 in the alpha; everything else writes 0
 *    (skinSpecNode: per material, by the node material's userData.skinSSS that render/tslMaterials.js sets on the figure's)
 *    and the output is cleared to 0. The blur takes the colour less the specular, and the specular is added back sharp (as
 *    WebGL's WP-SKIN7 does through the alpha);
 *  - prep: one tap a pixel: the diffuse (colour - specular, at most sss.clamp, never below 0) and the skin's depth (m) in the
 *    alpha, -1 off the skin (or on the sky's depth);
 *  - across, then down: the kernel's offsets (mm × sss.width) turned to pixels by the depth and the camera's projection, at
 *    most sss.maxPx; a neighbour off the skin, or a step deeper than sss.follow, gives the middle's colour instead; a pixel off
 *    the skin takes no taps (its taps in an If, read at level 0); across into a target of its own, down inline in the chain;
 *  - out: the blurred diffuse + the specular on the skin, the colour as it was elsewhere (its alpha kept).
 *  Two render targets the frame's size (prep, across: half float), one MRT output more on the scene's pass; no uniform
 *  buffer but three small uniforms (the near and far planes, the pixels a mm at 1 m) in each blur's fragment; no texture
 *  units in the figure's own program (test/webgpuUniformLimit.test.js).
 *
 *   SSS_OUTPUT                                 the scene pass's output name ('skinSpec')
 *   sssTaps(preset)                            the tier's kernel samples (odd, ≤ SSS_NMAX; 0 off): preset.figureLadder.sss, else LIVE's
 *   skinSpecNode                               the MRT output's node (vec4: the skin's specular, its mask)
 *   withSkinOutput(outs)                       outs with SSS_OUTPUT added → mrt(outs), its clear colour 0
 *   skinSSSNode(color, depth, spec, cam, n, o) the colour with the SSS (vec4 node); cam: { camera } (read each frame)
 *   new StageNodeSSS(renderer) .draw(scene, camera, w, h)  the editor stage's frame with it (render/stage.js on WebGPU: the
 *                                              scene's pass, the blur, tone mapping and sRGB onto the canvas); false when off
 *                                              (.draw(…, dof): WP-PORTRAIT's depth of field after it, render/tslDof.js; drawn
 *                                              for it alone where the tier has no SSS)
 */
const S = SKIN.sss;
export const SSS_OUTPUT = 'skinSpec';

/** The tier's kernel samples (as skinSSS.js SkinSSSPass.kernelN: odd, at most SSS_NMAX, 0 off). */
export function sssTaps(preset = null) {
  const v = preset?.figureLadder?.sss ?? LIVE.figureLadder?.sss ?? 0;
  const n = Math.min(SSS_NMAX, Math.max(0, Math.round(v)));
  return n > 2 ? n | 1 : 0;
}

/** The skin's specular and its mask, per material: the figure's node material (userData.skinSSS) its own, any other 0. */
export const skinSpecNode = Fn((builder) => (builder.material?.userData?.skinSSS ? vec4(property('vec3', 'totalSpecular'), step(0.5, property('float', 'tsl_skin'))) : vec4(0)))();

/** The scene pass's outputs with the skin's: → the mrt node, SSS_OUTPUT cleared to 0 (the sky's pixels not skin). */
export function withSkinOutput(outs) {
  const m = mrt({ ...outs, [SSS_OUTPUT]: skinSpecNode });
  m.setClearColor(SSS_OUTPUT, 0x000000, 0);
  return m;
}

/**
 * The colour with the skin's SSS: color (the scene's colour texture node), depth (its depth texture node), spec (SSS_OUTPUT's
 * texture node), cam ({ camera }: its near, far and projection read each render), n the kernel's samples (> 2); texture: drawn
 * into a target of its own (a node after it samples it elsewhere than its own pixel: three's SSRNode).
 */
export function skinSSSNode(color, depth, spec, cam, n, { texture = false } = {}) {
  const range = n > 20 ? 3 : 2;
  const K = sssKernel(n);
  const near = uniform(0.1).onRenderUpdate(() => cam.camera?.near ?? 0.1);
  const far = uniform(1000).onRenderUpdate(() => cam.camera?.far ?? 1000);
  // (pixels a mm of skin at 1 m, per pixel of the frame's height: × screenSize.y in the shader)
  const pxMm = uniform(0.0005).onRenderUpdate(() => (0.001 * (cam.camera?.projectionMatrix?.elements?.[5] ?? 1)) / 2);
  const maxPx = S.maxPx / (range * S.width);
  // (WP-SKINTONE: the kernel's strength by the nearest figure's skin tone, as skinSSS.js uKs: the middle + this × (the blur − the middle))
  const ks = uniform(new Vector3(1, 1, 1)).onRenderUpdate(() => ks.value.fromArray(sssToneScale()));
  // prep: the diffuse and the skin's depth, one tap a pixel
  const prep = rtt(
    Fn(() => {
      const c = color.sample(screenUV), sp = spec.sample(screenUV), d = depth.sample(screenUV).r;
      const on = sp.a.greaterThan(0.5).and(d.lessThan(1));
      const z = perspectiveDepthToViewZ(d, near, far).negate();
      const dif = clamp(c.rgb.sub(sp.rgb), 0.0, SSS_CLAMP);
      return vec4(dif, select(on, z, float(-1)));
    })()
  );
  // a blur along dir (pixels) over src (rgb the diffuse, a the depth or -1): the kernel's taps where the middle is skin
  const blur = (src, dir) =>
    Fn(() => {
      const m = src.sample(screenUV).level(0);
      const z = m.a;
      const out = vec4(m.rgb, -1).toVar();
      If(z.greaterThan(0), () => {
        const px = min(pxMm.mul(screenSize.y).div(z), maxPx);
        const step0 = dir.div(screenSize).mul(px);
        const sum = vec3(0).toVar();
        for (let i = 0; i < n; i++) {
          const w = vec3(K[i * 4], K[i * 4 + 1], K[i * 4 + 2]), o = K[i * 4 + 3] * S.width;
          if (o === 0) {
            sum.addAssign(w.mul(m.rgb));
            continue;
          }
          const s = src.sample(screenUV.add(step0.mul(o))).level(0);
          const sc = select(s.a.greaterThan(0), mix(s.rgb, m.rgb, clamp(abs(s.a.sub(z)).div(S.follow), 0.0, 1.0)), m.rgb);
          sum.addAssign(w.mul(sc));
        }
        out.assign(vec4(m.rgb.add(ks.mul(sum.sub(m.rgb))), z));
      });
      return out;
    })();
  const across = rtt(blur(prep, vec2(1, 0)));
  const down = blur(across, vec2(0, 1));
  const out = Fn(() => {
    const c = color.sample(screenUV);
    const sp = spec.sample(screenUV);
    const b = down;
    return select(b.a.greaterThan(0), vec4(b.rgb.add(sp.rgb), c.a), c);
  })();
  return texture ? rtt(out) : out;
}

/**
 * The editor stage's frame with the skin's SSS on WebGPU (render/stage.js draw; human.html, the Rig, the bench's rig shots):
 * the scene's pass with the skin's output, the blur, then the renderer's tone mapping and sRGB onto the canvas. Drawn only
 * when the canvas is the view's size (the pipeline draws the whole canvas; else the stage draws as before, without it).
 */
export class StageNodeSSS {
  constructor(renderer) {
    this.renderer = renderer;
    this.cam = { camera: null };
    this.pipeline = null;
    this.n = 0;
    this.scenePass = null;
  }
  build(scene, camera, n, dof = false) {
    this.pipeline?.dispose?.();
    this.scenePass?.dispose?.();
    // (WP-HAIRSTRANDS: with MSAA, skin.json sss.stageSamples (4); it was 0, so on high and ultra the WebGPU stage drew without
    // the canvas's samples: the hair's strands, cut along their length and opaque, need them for their edges)
    const P = (this.scenePass = pass(scene, camera, { samples: S.stageSamples ?? 4 }));
    if (n) P.setMRT(withSkinOutput({ output }));
    let col = n ? skinSSSNode(P.getTextureNode('output'), P.getTextureNode('depth'), P.getTextureNode(SSS_OUTPUT), this.cam, n) : P.getTextureNode('output');
    // (WP-PORTRAIT: the thin lens's depth of field over it, in linear HDR before the tone mapping: render/tslDof.js)
    this.dofU ??= dofUniforms();
    if (dof) col = thinLensDof(col, P, this.dofU);
    this.pipeline = new RenderPipeline(this.renderer);
    this.pipeline.outputColorTransform = false;
    this.pipeline.outputNode = renderOutput(vec4(col.rgb, 1), this.renderer.toneMapping, this.renderer.outputColorSpace);
    this.n = n;
    this.dofOn = !!dof;
    this.tone = this.renderer.toneMapping;
  }
  /**
   * → true when it drew the frame onto the canvas, false when off (no kernel at the tier and no depth of field, the canvas
   * not the view's size). dof (WP-PORTRAIT): render/depthOfField.js dofSettings's for this frame, or null.
   */
  draw(scene, camera, w, h, dof = null) {
    const r = this.renderer, n = sssTaps();
    const cv = r.domElement;
    if ((!n && !dof) || !camera?.isPerspectiveCamera || cv?.width !== w || cv?.height !== h) return false;
    if (!this.pipeline || n !== this.n || !!dof !== this.dofOn || this.tone !== r.toneMapping) this.build(scene, camera, n, dof);
    if (dof) setDofUniforms(this.dofU, dof, camera);
    this.scenePass.scene = scene;
    this.scenePass.camera = camera;
    this.cam.camera = camera;
    const sc = r.getScissorTest?.();
    r.setScissorTest?.(false);
    try {
      this.pipeline.render();
    } finally {
      r.setScissorTest?.(sc);
    }
    return true;
  }
  dispose() {
    this.pipeline?.dispose?.();
    this.scenePass?.dispose?.();
    this.pipeline = this.scenePass = null;
  }
}

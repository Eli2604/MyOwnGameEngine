import * as THREE from 'three';
import SHADOW_RULES from '../files/rules/shadows.json' with { type: 'json' };
import { lightFrame } from './shadowCascades.js';
import { patchShader } from './shaderPatch.js';
import { hairDomCasters } from './hairOpacity.js';
import { EYE_KEY_SHADOW_HOOK } from '../operator/eyeShade.js';

/**
 * The key light's close map round the nearest figure's head (WP-FACELIGHT, FEAT-494 point 4; docs/engine/rendering/
 * shadows.md 'The figure's close map'; numbers: src/files/rules/shadows.json figure and the tiers' figure).
 *
 * Up close the nose, the brow ridge, the lashes and the lips shadowed only by the sun's nearest cascade (2-5 mm a texel at
 * best, PCSS-soft) or, on the editor's stage, by the studio key's one map (its box the whole field: ~1.6 cm a texel). Now,
 * on high and ultra, the nearest figure's head and shoulders are drawn from the key into a small square map of their own
 * (1024² on ultra over ~0.7 m: ~0.7 mm a texel; 512² on high, drawn every other frame), a separate pass and target, so his
 * fragment cost grows by the lookup alone:
 *
 *  - the casters: that figure's own meshes that cast (his body, his ICT head with its lash cards, his kit) and his hair's
 *    cards (render/hairOpacity.js's casters on his skeleton: the cards' own dithered depth material, render/cardShadows.js
 *    hairCardDepth, so the hair casts its opacity shadow); each with its customDepthMaterial (his dual-quaternion skinned
 *    depth, operator/dqSkin.js) or a plain depth material; nothing else is drawn into it;
 *  - the box: square round his head bone (lifted by `lift`), half side `radius`, its centre snapped to whole texels in the
 *    light's frame (no crawl as he stands), `back` m kept towards the light;
 *  - the lookup (render/shadowCascades.js FIG_GLSL, in the programs patched by figureCloseShadow: the figure's, his ICT
 *    head's (the same program) and the hair cards'): the normal offset and the projection in the vertex stage, FIG_TAPS
 *    reads in the fragment, in place of the first directional light's shadow where the map covers the point.
 *
 * Off (medium and below; no head within the close rung's reach; the key's shadow off): no target, no pass, the lookup
 * skipped by its uniform (uFigShP.x 0). WebGL only: the WebGPU path's node materials keep the key's own map (see Left).
 *
 *   figureShadowHead(mesh, root)   a figure's head mesh (his ICT head) and his root (what is drawn into the map)
 *   figureCloseShadow(material)    a material reads the map (a patch: the vertex stage's coordinate, FIG_CLOSE)
 *   FIG_U                          the uniforms the patched programs share
 *   figureFit(c, sd, size, R)      the box round a head: { a, b, d, r, texel, right, up } (pure)
 *   pickFigure(list, eye, range)   the nearest head within reach (pure)
 *   new FigureShadowMap()          .update(renderer, { scene, camera, lightDir, tier, frame }) → on; .off(); .dispose()
 */
export const FIG = SHADOW_RULES.figure;

export const FIG_U = {
  uFigSh: { value: null },
  uFigShM: { value: new THREE.Matrix4() },
  // (x on, y the normal offset m, z the bias in the map's depth, w the filter's radius in the map's uv)
  uFigShP: { value: new THREE.Vector4(0, 0, 0, 0) },
};

/** The vertex stage's part: the map's coordinate of this point, offset along its normal (an orthographic box: exact per vertex). (Exported for the motion twin, operator/shader.js MOTION_DROPS, which leaves it out: WP-OPCOMPILE5.) */
const FIG_VERT_DECL = `
#if defined( USE_SHADOWMAP ) && defined( SHADOWMAP_TYPE_PCF ) && NUM_DIR_LIGHT_SHADOWS > 0
uniform mat4 uFigShM;
uniform vec4 uFigShP;
varying vec3 vFigC;
#endif`;
export const FIG_VERT = `
#if defined( USE_SHADOWMAP ) && defined( SHADOWMAP_TYPE_PCF ) && NUM_DIR_LIGHT_SHADOWS > 0
	vFigC = ( uFigShM * vec4( worldPosition.xyz + shadowWorldNormal * uFigShP.y, 1.0 ) ).xyz; // (WP-FACELIGHT: render/figureShadow.js)
#endif`;

/** (WP-EYES2's hook, operator/eyeShade.js) the eye's key shadow: the close map's where the program has its lookup, else 1. */
const EYE_KEY_SHADOW = `
#if defined( USE_SHADOWMAP ) && defined( SHADOWMAP_TYPE_PCF ) && NUM_DIR_LIGHT_SHADOWS > 0
float figKey();
float eyKeySh(){return figKey();}
#else
${EYE_KEY_SHADOW_HOOK}
#endif
`;

/**
 * A material reads the close map (once; a patch, so its program is its own: render/shaderPatch.js). Anchors: three's
 * common and shadowmap_vertex chunks in its vertex stage (missing: nothing patched, FIG_SHADOW stays its argument), FIG_CLOSE
 * ahead of its fragment.
 */
export function figureCloseShadow(material) {
  return patchShader(material, 'figClose', (sh) => {
    // (a text without three's chunks, a test's stand-in or another path's: left as it is, the key's own shadow read)
    if (!['#include <common>', '#include <shadowmap_vertex>'].every((a) => sh.vertexShader.includes(a))) return;
    Object.assign(sh.uniforms, FIG_U);
    sh.vertexShader = sh.vertexShader.replace('#include <common>', `#include <common>${FIG_VERT_DECL}`).replace('#include <shadowmap_vertex>', `#include <shadowmap_vertex>${FIG_VERT}`);
    sh.fragmentShader = `#define FIG_CLOSE\n${sh.fragmentShader}`;
    // (WP-EYES2's hook: the figure's eye takes the key's close shadow on all its key-light terms; figKey is defined with the lookup)
    if (sh.fragmentShader.includes(EYE_KEY_SHADOW_HOOK)) sh.fragmentShader = sh.fragmentShader.replace(EYE_KEY_SHADOW_HOOK, EYE_KEY_SHADOW);
  });
}

const HEADS = new Map(); // (head mesh -> his root)
/** A figure's head (his ICT head mesh, skinned: its head bone carries the box) and his root (his meshes drawn into the map). */
export function figureShadowHead(mesh, root) {
  if (mesh) HEADS.set(mesh, root ?? mesh.parent ?? mesh);
  return mesh;
}
export const figureShadowHeads = () => HEADS;

/** The nearest head within range m of the eye: list [{ c, key }] → the entry or null. */
export function pickFigure(list, eye, range = FIG.range) {
  let best = null, bd = Infinity;
  for (const h of list) {
    const d = h.c.distanceTo(eye);
    if (d <= range && d < bd) (best = h), (bd = d);
  }
  return best;
}

const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

/**
 * The box round a head at c (array), the light towards sd (unit array), size texels a side, half side R: its centre in the
 * light's frame (right a, up b, towards the light d) snapped to whole texels, r its half side, texel m.
 */
export function figureFit(c, sd, size, R = FIG.radius) {
  const texel = (2 * R) / size;
  const { right, up } = lightFrame(sd);
  return { a: Math.round(dot(c, right) / texel) * texel, b: Math.round(dot(c, up) / texel) * texel, d: dot(c, sd), r: R, texel, right, up };
}

const BIAS = new THREE.Matrix4().set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1);
const _m = new THREE.Matrix4(), _v = new THREE.Vector3(), _x = new THREE.Vector3(), _y = new THREE.Vector3(), _z = new THREE.Vector3();

/** A head mesh's head bone in the world (else its own place). */
function headAt(m, out) {
  const sk = m.skeleton;
  if (sk) {
    const i = (m.userData.figShBone ??= Math.max(0, sk.bones.findIndex((b) => b.name === 'head')));
    return out.setFromMatrixPosition(sk.bones[i].matrixWorld);
  }
  return out.setFromMatrixPosition(m.matrixWorld);
}
/** Shown, and under scene (every parent visible). */
function shownIn(o, scene) {
  for (let p = o; p; p = p.parent) {
    if (!p.visible) return false;
    if (p === scene) return true;
  }
  return false;
}

/** The map: its target made at the tier's size, drawn every tier.every frames while a head is within reach. */
export class FigureShadowMap {
  constructor() {
    this.size = 0;
    this.on = false;
    this.cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 2);
    this.cam.matrixAutoUpdate = false;
    this.depth = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking });
    this.depth.name = 'figShadow:depth';
    this.drawn = 0; // (meshes drawn into it the last time)
    this.frames = 0;
    this.fit = null;
    this.head = null;
    this._cc = new THREE.Color();
    this._ready = new WeakMap();
  }
  ensure(size) {
    if (this.size === size) return;
    this.target?.dispose();
    this.size = size;
    const dt = new THREE.DepthTexture(size, size);
    dt.compareFunction = THREE.LessEqualCompare;
    dt.minFilter = dt.magFilter = THREE.LinearFilter;
    dt.name = 'figShadow';
    this.target = new THREE.WebGLRenderTarget(size, size, { depthBuffer: true, depthTexture: dt, type: THREE.UnsignedByteType });
    this.target.texture.name = 'figShadowColour';
  }
  /** Off: the programs skip the lookup (no read). */
  off() {
    this.on = false;
    this.head = null;
    FIG_U.uFigShP.value.x = 0;
    FIG_U.uFigSh.value = null;
  }
  /** The meshes of root drawn into the map: shown, casting, opaque; and his hair's cards (on his skeleton). */
  casters(root, skeleton) {
    const out = [];
    root.traverseVisible((o) => {
      if ((o.isMesh || o.isSkinnedMesh) && o.castShadow && !o.material?.transparent) out.push(o);
    });
    for (const m of hairDomCasters()) if (m.parent && m.skeleton && m.skeleton === skeleton && m.customDepthMaterial && !out.includes(m) && m.visible) out.push(m);
    return out;
  }
  /**
   * The frame's map: tier the tiers' figure ({ on, size, every }), lightDir towards the key (world, unit), the heads within
   * reach of camera under scene; range: the close rung's reach (m) if less than the rules'. → whether it is on this frame.
   */
  update(renderer, { scene, camera, lightDir, tier, range = FIG.range }) {
    if (!tier?.on || !(tier.size > 0) || !renderer || renderer.isWebGPURenderer || !lightDir || !camera) return this.off(), false;
    const list = [];
    for (const [m, root] of HEADS) {
      if (!m.parent) {
        HEADS.delete(m);
        continue;
      }
      if (!shownIn(m, scene)) continue;
      list.push({ c: headAt(m, new THREE.Vector3()), m, root });
    }
    camera.getWorldPosition(_v);
    const P = pickFigure(list, _v, Math.min(FIG.range, range));
    if (!P) return this.off(), false;
    this.ensure(tier.size);
    const every = Math.max(1, tier.every | 0);
    // (between draws the map and its matrix stay the last drawn, together; at once for another figure)
    if (this.on && this.head === P.m && this.frames++ % every !== 0) return true;
    this.frames = 1;
    const sd = [lightDir.x, lightDir.y, lightDir.z];
    const c = P.c;
    c.y += FIG.lift;
    const F = (this.fit = figureFit([c.x, c.y, c.z], sd, tier.size));
    const cam = this.cam;
    _x.fromArray(F.right);
    _y.fromArray(F.up);
    _z.copy(lightDir);
    cam.matrixWorld.makeBasis(_x, _y, _z).setPosition(_x.clone().multiplyScalar(F.a).addScaledVector(_y, F.b).addScaledVector(_z, F.d + F.r + FIG.back));
    cam.matrixWorldInverse.copy(cam.matrixWorld).invert();
    cam.left = cam.bottom = -F.r;
    cam.right = cam.top = F.r;
    cam.near = 0;
    cam.far = FIG.back + 2 * F.r;
    cam.updateProjectionMatrix();
    const meshes = this.casters(P.root, P.m.skeleton);
    const r = renderer;
    if (this.compiling(r, meshes)) return this.off(), false;
    const was = { target: r.getRenderTarget(), auto: r.autoClear, alpha: r.getClearAlpha(), shadow: r.shadowMap.autoUpdate };
    r.getClearColor(this._cc);
    r.autoClear = false;
    // (the map's own pass draws no shadow maps)
    r.shadowMap.autoUpdate = false;
    try {
      r.setRenderTarget(this.target);
      r.setClearColor(0xffffff, 1);
      r.clear(true, true, false);
      for (const m of meshes) {
        const mat = m.material;
        m.material = this.depthOf(m);
        // (the mesh alone, not what hangs under it: its children drawn as themselves, or not at all here)
        const kids = m.children;
        m.children = [];
        try {
          r.render(m, cam);
        } finally {
          m.children = kids;
          m.material = mat;
        }
      }
    } finally {
      r.setClearColor(this._cc, was.alpha);
      r.autoClear = was.auto;
      r.shadowMap.autoUpdate = was.shadow;
      r.setRenderTarget(was.target);
    }
    FIG_U.uFigShM.value.copy(BIAS).multiply(cam.projectionMatrix).multiply(cam.matrixWorldInverse);
    const depthRange = cam.far - cam.near;
    FIG_U.uFigShP.value.set(1, FIG.normal * F.texel, FIG.bias / depthRange, FIG.soft / (2 * F.r));
    FIG_U.uFigSh.value = this.target.depthTexture;
    this.drawn = meshes.length;
    this.head = P.m;
    this.on = true;
    return true;
  }
  /** A caster's depth material: its own (his skinning, the cards' dithered shape) or the plain one. */
  depthOf(m) {
    return m.customDepthMaterial ?? this.depth;
  }
  /**
   * (the depth materials' programs as this pass draws them: no lights, into the map's target; three's compileAsync, the page
   * not held by a compile on D3D) → whether one is still compiling. The map stays off till they are in.
   */
  compiling(r, meshes) {
    if (typeof r.compileAsync !== 'function') return false;
    let wait = false;
    for (const m of meshes) {
      const d = this.depthOf(m);
      // (a program a depth material and geometry: skinned or not, its morphs)
      let geos = this._ready.get(d);
      if (!geos) this._ready.set(d, (geos = new WeakMap()));
      const st = geos.get(m.geometry);
      if (st === true) continue;
      wait = true;
      if (st === false) continue;
      geos.set(m.geometry, false);
      const mat = m.material, was = r.getRenderTarget(), kids = m.children;
      m.material = d;
      m.children = [];
      r.setRenderTarget(this.target);
      let p = null;
      try {
        p = r.compileAsync(m, this.cam);
      } catch {
        p = null;
      } finally {
        m.material = mat;
        m.children = kids;
        r.setRenderTarget(was);
      }
      const done = () => geos.set(m.geometry, true);
      Promise.resolve(p).then(done, done);
    }
    return wait;
  }
  dispose() {
    this.off();
    this.target?.dispose();
    this.target = null;
    this.depth.dispose();
    this.size = 0;
  }
}

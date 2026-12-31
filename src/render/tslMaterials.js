import * as THREE from 'three';
import { MeshStandardNodeMaterial, MeshPhysicalNodeMaterial, MeshBasicNodeMaterial, MeshLambertNodeMaterial, MeshPhongNodeMaterial, MeshToonNodeMaterial, MeshNormalNodeMaterial, MeshMatcapNodeMaterial, LineBasicNodeMaterial, LineDashedNodeMaterial, PointsNodeMaterial, SpriteNodeMaterial, ShadowNodeMaterial } from 'three/webgpu';
import {
  Fn, float, int, diffuseColor, vec2, vec3, vec4, uniformArray, reference, materialReference, texture, attribute, varying, positionLocal, positionWorld, normalLocal, normalWorldGeometry, normalViewGeometry,
  modelScale, modelWorldMatrix, modelWorldMatrixInverse, modelViewMatrix, cameraViewMatrix, cameraProjectionMatrix, materialColor, materialRoughness, materialMetalness,
  property, If, Discard, min, mix, smoothstep, clamp, floor, fract, dot, normalize, abs, max, pow, sin, cos, sqrt, exp, select, dFdx, dFdy, length, cross, step,
  vertexColor, mod, Loop, Break, cameraPosition,
} from 'three/tsl';
import RULES from '../files/rules/gpuPath.json' with { type: 'json' };
import { patchesOf } from './shaderPatch.js';
import { MAT_GLOBAL } from './materials.js';
import { PBR_LAYERS, PBR_UNIFORMS } from './pbr.js';
import { POM, wallPomDepth, WALL_POM } from './groundBlend.js';
import { SEA_WAVES } from './ocean.js';
import { SETTLE_UNIFORMS } from './settleCover.js';
import { settleCover, pbrDecal, litWith, withProbes, hairCardNode, coatCardNode, eyeNode, skinReliefNode, setProbeGrid, lookFrame, matVec4, sharedArray, pbrLayerRows, surfaceNormalView, liveTexture } from './tslLook.js';
import { RELIEF_FEATURES, RELIEF_TINT, RELIEF_VEIN_H } from './skinRelief.js';
import { particleMaterial, moonMaterial, skyClouds, skyPhysical, pointsAsSprites } from './tslFx.js';
import { faceSurface, faceRows, vec4s, withMouthLight, withMouthDebug, mouthDebugMode, headL } from './tslFace.js';
// (the figure's procedural surface and skin, WP-WGPU3C)
import { figureProcedural } from './tslFigure.js';
import { teethFadeNode, teethRows, teethPlaceNode, teethCloseSurface, isCloseTeeth } from './tslTeeth.js';
import { bumpNormal, RED_K, SKIN_GLSL_NUMBERS, curvRow, noSssFloor, transmitTint } from './tslSkin.js';
const BUMP_K = SKIN_GLSL_NUMBERS.bump.k;
import { bodyHairNode, wetSkinNode, wxRegionNode, skinVeinsNode, skinMarksNode, neckCreaseNode, neckCreaseAmps, neckMoveNode, headY } from './tslBody.js';
// (WP-GPUNECKHAIR: the hair's deep opacity map's passes on this path, registered with render/hairOpacity.js)
import './tslHairDom.js';
// (FEAT-494 WP-DQGPU: the figure's volume-keeping skinning in three's NodeMaterial.setupPosition)
import './tslSkinDQ.js';
import { handSurface } from './tslHand.js';
import { vertexPaintSurface } from './tslVertexPaint.js';
// (a lighter rung's baked detail over its look, FEAT-464)
import { lodBakeSurface } from './tslLodBake.js';
import { seaWaves, seaNode } from './tslShore.js';
import { groomShellNode, groomLockNode } from './tslGroom.js';
import { pbrMacroVary, pbrWeather, pbrHeightK, isGlass, roofShare, withRoof } from './tslPbr.js';
import { furShellNode, featherCardNode } from './tslFur.js';
// (the hoofed beasts' and the fox's hide shells: WP-BEASTSHELL)
import { beastShellNode } from './tslBeastShell.js';
// (the apes' and monkeys' coat, their skin and shells of hair: WP-APESHELL)
import { apeShellNode } from './tslApeShell.js';
// (the garments' weave, weather and holes: WP-WGPU3E)
import { clothNode } from './tslCloth.js';
import { weatherRows, traceLookups, TRACE_ROWS } from './tslWeather.js';
import { defaultChartTexture } from '../operator/bodyHairMaskFig.js';
import { RIV_ROWS } from '../sim/bodyWet.js';

export { setProbeGrid, lookFrame };
// (the aerial perspective in the scene's fog slot: render/tslAerial.js, render/view.js initNodePath)
export { aerialFogNode } from './tslAerial.js';

/**
 * The core materials as TSL node materials (FEAT-332, AAA roadmap A15 stage 1; docs/engine/rendering/renderer-core.md
 * "The WebGPU path"; the list: src/files/rules/gpuPath.json `ported` and `notPorted`).
 *
 * The engine's materials stay three's classic ones with their GLSL patches (render/shaderPatch.js), so the WebGL path
 * draws exactly as before. On the WebGPU path three turns each classic material into its node version as it builds it
 * (renderer.library.fromMaterial); installNodeMaterials puts this module in front of that: a material whose patches
 * are ported gets its TSL version (the same uniforms, read from the material each frame: one program per kind, as
 * on WebGL), one with patches not ported gets three's node version of its kind (the patch's effect left out, named in
 * the stats), a ShaderMaterial not ported is not drawn (no broken white shapes).
 *
 *   portOf(material)                 -> { via, patches, lost }: how the WebGPU path draws it (pure: no node built)
 *                                       via: 'node' (a node material already), 'tsl:mat' | 'tsl:pbr' | 'tsl:terrain' |
 *                                       'tsl:figure' | 'tsl:cloth' | 'tsl:sea' | 'tsl:sky', stage 2's 'tsl:hair' | 'tsl:shells' | 'tsl:locks' | 'tsl:coat' | 'tsl:fur' | 'tsl:beast' | 'tsl:ape' |
 *                                       'tsl:eye' | 'tsl:particles' | 'tsl:moon' | 'tsl:smoke' (ported: render/tslLook.js,
 *                                       render/tslFx.js, render/tslGroom.js), 'three' (three's
 *                                       node version of its kind), 'hidden' (a ShaderMaterial not ported: not drawn)
 *   nodeMaterialFor(material, env)   -> the NodeMaterial it is drawn with (null: three's own conversion is enough)
 *   installNodeMaterials(renderer, env)  the hook (render/view.js on the WebGPU path); env: { ctx } the PBR layers'
 *                                       copies (render/pbr.js pbrContext) and fill() to ask for the ones wanted
 *   nodeMaterialStats()              -> { built: { via: n }, lost: { patch: n }, errors }
 *   TSL_PORTS                        the patch → via table (from the rules' `ported`)
 */
export const TSL_PORTS = Object.fromEntries(RULES.ported.filter((p) => p.patch).map((p) => [p.patch, p.via]));
// (WP-GPULOOK: patches whose material is not drawn while unported, three's plain conversion of it wrong: gpuPath.json hidden)
const HIDDEN = new Set(RULES.hidden?.patches ?? []);
const TAGGED = Object.fromEntries(RULES.ported.filter((p) => p.tag).map((p) => [p.tag, p.via]));
// (a material with several ported patches: the most specific first; the library's 'mat' and the PBR set's combine)
// ('tsl:vpaint' last: a copy's vertex paint is laid over whichever port draws its base, FEAT-367: render/tslVertexPaint.js)
// ('tsl:fur', 'tsl:feathers': the creatures' fur shells and the feathers' cards, render/tslFur.js, WP-WGPU3A; the cards are
// the library's too, 'mat': theirs first, the library's look laid over by their port; 'tsl:beast': the hoofed beasts' and the
// fox's hide shells, render/tslBeastShell.js, WP-BEASTSHELL; 'tsl:ape': the apes' and monkeys' coat, render/tslApeShell.js, WP-APESHELL)
// ('tsl:lodbake' after it: a lighter rung's baked detail over whichever port draws its look, FEAT-464: render/tslLodBake.js)
// ('tsl:dust' after it: the settled dust's live layer over its base, render/dustLayer.js, WP-GPUWORLD3)
const ORDER = ['tsl:hair', 'tsl:shells', 'tsl:locks', 'tsl:coat', 'tsl:fur', 'tsl:beast', 'tsl:ape', 'tsl:feathers', 'tsl:eye', 'tsl:figure', 'tsl:cloth', 'tsl:terrain', 'tsl:sea', 'tsl:pbr', 'tsl:mat', 'tsl:vpaint', 'tsl:lodbake', 'tsl:dust', 'tsl:arch'];

/** The classic material types three's node library converts (three/webgpu StandardNodeLibrary). */
const NODE_CLASS = {
  MeshStandardMaterial: MeshStandardNodeMaterial,
  MeshPhysicalMaterial: MeshPhysicalNodeMaterial,
  MeshBasicMaterial: MeshBasicNodeMaterial,
  MeshLambertMaterial: MeshLambertNodeMaterial,
  MeshPhongMaterial: MeshPhongNodeMaterial,
  MeshToonMaterial: MeshToonNodeMaterial,
  MeshNormalMaterial: MeshNormalNodeMaterial,
  MeshMatcapMaterial: MeshMatcapNodeMaterial,
  LineBasicMaterial: LineBasicNodeMaterial,
  LineDashedMaterial: LineDashedNodeMaterial,
  PointsMaterial: PointsNodeMaterial,
  SpriteMaterial: SpriteNodeMaterial,
  ShadowMaterial: ShadowNodeMaterial,
};

/** How the WebGPU path draws a material: { via, patches, lost } (pure). */
export function portOf(m) {
  if (!m) return { via: 'none', patches: [], lost: [] };
  if (m.isNodeMaterial) return { via: 'node', patches: [], lost: [] };
  const tag = m.userData?.tsl;
  if (tag && TAGGED[tag]) return { via: TAGGED[tag], patches: [], lost: [] };
  if (m.isShaderMaterial || m.isRawShaderMaterial) return { via: 'hidden', patches: [], lost: [] };
  const patches = patchesOf(m);
  const vias = patches.map((p) => TSL_PORTS[p]).filter(Boolean);
  const lost = patches.filter((p) => !TSL_PORTS[p]);
  const via = ORDER.find((v) => vias.includes(v)) ?? (NODE_CLASS[m.type] && !patches.some((p) => HIDDEN.has(p)) ? 'three' : 'hidden');
  return { via, patches, lost };
}

const STATS = { built: {}, lost: {}, errors: 0 };
export const nodeMaterialStats = () => ({ built: { ...STATS.built }, lost: { ...STATS.lost }, errors: STATS.errors });

/** Three's node version of a classic material (as its library does: every field carried over). */
export function convert(m) {
  const C = NODE_CLASS[m.type];
  if (!C) return null;
  const n = new C();
  for (const k in m) n[k] = m[k];
  return n;
}

/**
 * Everything a ray from the camera through a point of the screen meets (WP-GPUWORLD3: the harbour's quay drawn white over
 * its own surface, z-fighting with it in a streaked noise, so a second surface lies on the ground there): every shown mesh
 * hit, nearest first, with how the WebGPU path draws its material (portOf: via, the patches, those lost), its colour,
 * vertex colours, map, transparency, polygon offset, render order and layers. sx, sy: 0..1 from the top left. In the
 * console (either path): `(await import('/src/render/tslMaterials.js')).gpuHitsAt(__fs.view, 0.5, 0.7)`.
 */
export function gpuHitsAt(view, sx = 0.5, sy = 0.7, max = 12) {
  const rc = new THREE.Raycaster();
  rc.layers.enableAll();
  rc.setFromCamera(new THREE.Vector2(sx * 2 - 1, 1 - sy * 2), view.camera);
  const shown = (o) => {
    for (let p = o; p; p = p.parent) if (!p.visible) return false;
    return true;
  };
  return rc
    .intersectObject(view.scene, true)
    .filter((h) => shown(h.object))
    .slice(0, max)
    .map((h) => {
      const o = h.object;
      const m = Array.isArray(o.material) ? o.material[h.face?.materialIndex ?? 0] : o.material;
      const P = portOf(m);
      return {
        d: +h.distance.toFixed(4),
        name: o.name || o.parent?.name || '',
        type: o.type,
        mat: m?.type ?? null,
        via: P.via,
        patches: P.patches,
        lost: P.lost,
        color: m?.color?.getHexString?.() ?? null,
        vertexColors: !!m?.vertexColors,
        map: !!m?.map,
        transparent: !!m?.transparent,
        polygonOffset: m?.polygonOffset ? [m.polygonOffsetFactor, m.polygonOffsetUnits] : null,
        renderOrder: o.renderOrder,
        layers: o.layers.mask,
      };
    });
}

// (WP-GPUWORLD: classic material -> whether the WebGPU path does not draw it: portOf's 'hidden', or a stand-in given)
const NOT_DRAWN = new WeakMap();
/** Whether the WebGPU path leaves a classic material out of every pass (pure but for its cache). */
export function notDrawn(m) {
  if (!m || m.isNodeMaterial) return false;
  let v = NOT_DRAWN.get(m);
  if (v === undefined) NOT_DRAWN.set(m, (v = portOf(m).via === 'hidden'));
  return v;
}

/**
 * The renderer's object hook (WP-GPUWORLD): a material the path does not draw is skipped before its pipeline is made
 * (three makes the pipeline from the classic material's blending, depth write and colour mask, not the stand-in's).
 */
export function skipHidden(renderer) {
  if (!renderer?.setRenderObjectFunction || renderer.__tslSkipHidden) return false;
  const base = renderer.getRenderObjectFunction?.() ?? null;
  renderer.setRenderObjectFunction((object, scene, camera, geometry, material, ...rest) => {
    if (notDrawn(material)) return;
    if (base) return base(object, scene, camera, geometry, material, ...rest);
    return renderer.renderObject(object, scene, camera, geometry, material, ...rest);
  });
  renderer.__tslSkipHidden = true;
  return true;
}

/** Not drawn: a ShaderMaterial with no port yet (stage 2 on). */
export function hiddenMaterial() {
  const n = new MeshBasicNodeMaterial({ transparent: true, opacity: 0, depthWrite: false, colorWrite: false });
  n.name = 'tsl:hidden';
  return n;
}

/* ------------------------------------------------------------ helpers ------------------------------------------------------------ */

const ref4 = (path) => materialReference(path, 'vec4');
const refF = (path) => materialReference(path, 'float');
const refC = (path) => materialReference(path, 'color');
/** A plain [r, g, b, a] array uniform of the material (the figure's), as a vec4 in the shared object group (tslLook.js matVec4). */
const arr4 = matVec4;
/** A world-space direction into view space. */
const worldToView = (n) => normalize(cameraViewMatrix.mul(vec4(n, 0)).xyz);
// (arithmetic, not select: a select is a branch, and what is first worked out inside one is worked out again outside it)
const sgnOf = (x) => step(0.0, x).mul(2).sub(1);
const lin = (r, g, b) => vec3(r ** 2.2, g ** 2.2, b ** 2.2);

/* --------------------------------------------------- the material library ('mat') --------------------------------------------------- */

// render/materials.js MAT_GLSL's hash and value noise
const matH = (p0) => {
  const p = fract(p0.mul(0.3183099).add(0.1)).mul(17.0);
  return fract(p.x.mul(p.y).mul(p.z).mul(p.x.add(p.y).add(p.z)));
};
const matN = (x) => {
  const i = floor(x);
  const f0 = fract(x);
  const f = f0.mul(f0).mul(f0.mul(-2).add(3));
  const h = (a, b, c) => matH(i.add(vec3(a, b, c)));
  return mix(mix(mix(h(0, 0, 0), h(1, 0, 0), f.x), mix(h(0, 1, 0), h(1, 1, 0), f.x), f.y), mix(mix(h(0, 0, 1), h(1, 0, 1), f.x), mix(h(0, 1, 1), h(1, 1, 1), f.x), f.y), f.z);
};

/**
 * MAT_FRAG (render/materials.js) on a base { color, rough, metal }: the wandering colour and roughness, the wear, the
 * dirt, the wetness (the scene's and its own; extraWet: a garment's). The settled cover is not ported (gpuPath.json).
 */
export function matSurface(base, extraWet = null) {
  const A = ref4('userData.matU.uMatA.value');
  const B = ref4('userData.matU.uMatB.value');
  const Un = ref4('userData.matU.uMatUnder.value');
  const Wx = reference('value', 'vec4', MAT_GLOBAL.uMatWx);
  // (the object's own metres: its pattern moves with it, the same size however it is scaled)
  const O = varying(positionLocal.mul(modelScale));
  const Nw = normalize(normalWorldGeometry);
  const det = Wx.y;
  const on = det.greaterThan(0.5).and(A.w.add(A.y).add(A.z).greaterThan(0));
  const n1 = select(on, matN(O.mul(1.7)), float(0.5));
  const n2 = select(on, matN(O.mul(7.3).add(17.0)), float(0.5));
  const nm = n1.mul(0.65).add(n2.mul(0.35));
  const c0 = base.color.mul(A.w.mul(nm.sub(0.5)).mul(0.45).add(1));
  const r0 = clamp(base.rough.mul(A.w.mul(n2.sub(0.5)).mul(0.4).add(1)), 0.03, 1.0);
  const wr = A.z.mul(det).mul(smoothstep(0.66, 0.8, n2.mul(0.75).add(n1.mul(0.4))));
  const c1 = mix(c0, Un.xyz, wr);
  const m1 = mix(base.metal, Un.w, wr);
  const r1 = mix(r0, 0.45, wr.mul(0.5));
  const dk = A.y.mul(smoothstep(0.3, 0.8, n1.add(float(0.25).mul(float(0.5).sub(Nw.y.mul(0.5)))))).mul(mix(0.6, 1.0, det));
  const c2 = mix(c1, c1.mul(vec3(0.52, 0.47, 0.4)), dk);
  const r2 = mix(r1, 0.95, dk.mul(0.6));
  const m2 = m1.mul(float(1).sub(dk.mul(0.5)));
  const up = smoothstep(-0.2, 0.9, Nw.y);
  let wet = A.x;
  if (extraWet) wet = max(wet, extraWet);
  const wt = clamp(wet.add(Wx.x.mul(B.y).mul(mix(0.4, 1.0, up)).mul(n2.mul(0.6).add(0.7))), 0.0, 1.0);
  const c3 = c2.mul(float(1).sub(B.x.mul(0.55).mul(wt)));
  const r3 = mix(r2, mix(0.06, 0.2, n2), wt.mul(0.85));
  // the settled cover (render/settleCover.js: dust, sand; the snow × the rain's reach; stage 2)
  const K = reference('value', 'vec4', SETTLE_UNIFORMS.uSetK);
  const take = B.w.mul(select(K.x.greaterThan(1.5), B.y, float(1)));
  return settleCover({ ...base, color: c3, rough: r3, metal: m2 }, positionWorld, Nw, take);
}

/* ------------------------------------------------------ the PBR library's lookup ------------------------------------------------------ */

const TABLES = new WeakMap(); // ctx -> its tables as uniform arrays
/**
 * The layers' tables the lookup reads (each uniformArray a uniform buffer of its own on WebGPU, 12 a stage: WP-GPUWORLD2
 * packs them): rows (tslLook.js pbrLayerRows: x the tile, y hex-tiled, z the height bias, w the decals' share, shared by
 * every material), baseR (xyz the layer's mean colour, w baked yet in this ctx's copies: per ctx), info (uPbrInfo).
 */
export function tablesOf(ctx) {
  let T = TABLES.get(ctx);
  if (!T) {
    const rdy = ctx.uniforms.uPbrLRdy.value;
    const br = rdy.map(() => new THREE.Vector4());
    const fillBR = () => {
      const b = PBR_UNIFORMS.uPbrBase.value;
      for (let i = 0; i < br.length; i++) br[i].set(b[i]?.x ?? 0, b[i]?.y ?? 0, b[i]?.z ?? 0, rdy[i] ?? 0);
    };
    fillBR();
    const baseR = uniformArray(br, 'vec4').onRenderUpdate(fillBR);
    baseR.fillRows = fillBR;
    T = {
      A: ctx.uniforms.uPbrA.value,
      B: ctx.uniforms.uPbrB.value,
      rows: pbrLayerRows(),
      baseR,
      info: sharedArray(PBR_UNIFORMS.uPbrInfo.value, 'vec4'),
      hex: reference('value', 'float', PBR_UNIFORMS.uPbrHex),
    };
    TABLES.set(ctx, T);
  }
  return T;
}

// pbrH22 (render/pbr.js PBR_GLSL)
const h22 = (p) => {
  let p3 = fract(vec3(p.x, p.y, p.x).mul(vec3(0.1031, 0.103, 0.0973)));
  p3 = p3.add(dot(p3, p3.yzx.add(33.33)));
  return fract(vec2(p3.x, p3.x).add(p3.yz).mul(p3.zy));
};

/** pbrTap: one projection's lookup, hex-tiled (three taps at random offsets, blended by height) where the layer is marked. */
function pbrTap(T, uv, gx, gy, li) {
  const hexL = T.rows.element(li).y;
  const hexOn = step(0.5, hexL).mul(step(0.75, T.hex.mul(hexL))).toVar();
  const s = uv.mul(2.0);
  const sk = vec2(s.x, s.x.mul(-0.57735027).add(s.y.mul(1.15470054))).mul(1.7320508);
  const bs = floor(sk).toVar();
  const t = fract(sk).toVar();
  const tz = float(1).sub(t.x).sub(t.y);
  const sg = step(0.0, tz.negate()).toVar();
  const s2 = sg.mul(2).sub(1);
  const w3 = mix(vec3(1, 0, 0), vec3(tz.negate().mul(s2), sg.sub(t.y.mul(s2)), sg.sub(t.x.mul(s2))), hexOn).toVar();
  const offs = [vec2(sg, sg), vec2(sg, float(1).sub(sg)), vec2(float(1).sub(sg), sg)].map((c) => h22(bs.add(c)).mul(hexOn).toVar());
  let A = vec4(0), B = vec4(0), ks = float(0);
  ['x', 'y', 'z'].forEach((c, i) => {
    const at = uv.add(offs[i]);
    const a = texture(T.A, at).depth(li).grad(gx, gy).toVar();
    const b = texture(T.B, at).depth(li).grad(gx, gy).toVar();
    let k = w3[c].mul(a.w.add(0.2));
    k = k.mul(k);
    k = k.mul(k);
    A = A.add(a.mul(k));
    B = B.add(b.mul(k));
    ks = ks.add(k);
  });
  ks = max(ks, 1e-12).toVar();
  return { a: A.div(ks).toVar(), b: B.div(ks).toVar() };
}

// the wall layers' march depth a layer (constants: no uniform buffer of their own; groundBlend.js wallPomDepth)
const WALL_DEPTHS = PBR_LAYERS.map((l, i) => [i, wallPomDepth(l.name, l.relief, l.tile)]).filter(([, d]) => d > 0);
let WALL_U = null;
/**
 * The walls' parallax (FEAT-464; render/pbr.js pbrPom on a side projection, WebGL's): on what stands up, the projection
 * it faces most (x: zy, else z: xy), its uv as its tap reads it (f flips u), the eye in its plane's frame, marched in
 * uPbrPomW.x steps into the layer's height, the depth × (1 − smoothstep(near, far, the eye's distance)) and faded by the
 * footprint (horizon.json pom.fade), refined between the last two. → { useX, off (the move in the unflipped uv) }.
 */
function wallPom(T, li, q, dqx, dqy, n, w, sgn, eye) {
  WALL_U ??= reference('value', 'vec4', PBR_UNIFORMS.uPbrPomW);
  const W = WALL_U;
  // (built in a Fn of its own: If and Loop need a stack to build on, which pbrLookup has not) → (off, useX 1 / 0)
  const R = Fn(() => {
  let dep = float(0);
  for (const [i, d] of WALL_DEPTHS) dep = select(li.equal(i), float(d), dep);
  const useX = w.x.greaterThanEqual(w.z).toVar();
  const fx = select(useX, sgn.x, sgn.z.negate()).toVar();
  const f = vec2(fx, 1);
  const uv = select(useX, q.zy, q.xy).mul(f).toVar();
  const gx = select(useX, dqx.zy, dqx.xy).mul(f).toVar(), gy = select(useX, dqy.zy, dqy.xy).mul(f).toVar();
  const V = eye.V;
  const Vp = select(useX, vec3(V.z.mul(fx), V.x.mul(sgn.x), V.y), vec3(V.x.mul(fx), V.z.mul(sgn.z), V.y)).toVar();
  const k = float(1).sub(smoothstep(W.y, W.z, eye.D));
  const depth = dep.mul(k).mul(float(1).sub(smoothstep(POM.fade[0], POM.fade[1], max(length(gx), length(gy))))).toVar();
  const off = vec2(0).toVar();
  If(W.x.greaterThan(0.5).and(abs(n.y).lessThan(0.5)).and(depth.greaterThan(1e-5)).and(Vp.y.greaterThan(0.05)).and(max(w.x, w.z).greaterThan(0.03)), () => {
    const dir = Vp.xz.negate().div(max(Vp.y, 0.25)).mul(depth).toVar();
    const stepD = float(1).div(W.x).toVar();
    const d = float(0).toVar(), prevD = float(0).toVar(), prevGap = float(0).toVar();
    Loop({ start: 0, end: Math.max(1, WALL_POM.steps | 0), condition: '<=' }, ({ i }) => {
      If(float(i).greaterThan(W.x), () => {
        Break();
      });
      const gap = float(1).sub(texture(T.A, uv.add(dir.mul(d))).depth(li).grad(gx, gy).w).sub(d).toVar();
      If(gap.lessThanEqual(0), () => {
        d.assign(select(i.equal(0), float(0), mix(prevD, d, prevGap.div(max(prevGap.sub(gap), 1e-5)))));
        Break();
      });
      prevD.assign(d);
      prevGap.assign(gap);
      d.assign(min(1, d.add(stepD)));
    });
    // (back to the unflipped uv: f is ±1 on u)
    off.assign(dir.mul(d).mul(f));
  });
  return vec3(off, select(useX, float(1), float(0)));
  })();
  return { useX: R.z.greaterThan(0.5), off: R.xy };
}

/**
 * pbrSampleD (render/pbr.js): layer L at p (metres) with the unit normal n in the same space, triplanar, each
 * projection hex-tiled, the normals joined by the whiteout blend; the layer's mean colour until it is in.
 * → { a, h, r, m, n } nodes. The large-scale variation (pbrMacroVary, by the tier's uPbrMacro) over the baked layer, as
 * WebGL's (render/tslPbr.js, WP-WGPU3D); the parallax occlusion on paths and paving is not ported (gpuPath.json).
 * wn: the normal the projections are weighted by where not n (WebGL's pbrWN: the voxel surface's face normal where its
 * smoothed normal leans far off it), also the large-scale variation's plane, as WebGL's.
 * eye (the world's frame only: { V towards the eye, D its distance }): the walls' parallax by distance (FEAT-464, WebGL's
 * pbrPom on a side projection): a wall layer (brick, ashlar: groundBlend.js wallPomDepth) marched into its height on
 * what stands up, in full within lodBake.json walls.near m, none past far (wallPom).
 */
export function pbrLookup(ctx, L, p, n, scale = float(1), wn = null, eye = null) {
  const T = tablesOf(ctx);
  const li = int(L.add(0.5)).toVar();
  const its = float(1).div(T.rows.element(li).x.mul(scale)).toVar();
  const q = p.mul(its).toVar();
  const dqx = dFdx(p).mul(its).toVar(), dqy = dFdy(p).mul(its).toVar();
  const wN = wn ?? n;
  let w = abs(wN);
  w = w.mul(w);
  w = w.mul(w);
  w = w.div(w.x.add(w.y).add(w.z)).toVar();
  const sgn = vec3(sgnOf(n.x), sgnOf(n.y), sgnOf(n.z));
  // (the walls' march: the side projection the face looks along most, its move in the flipped uv its tap reads)
  const WP = eye ? wallPom(T, li, q, dqx, dqy, n, w, sgn, eye) : null;
  const AX = [
    { uv: WP ? q.zy.add(select(WP.useX, WP.off, vec2(0))) : q.zy, gx: dqx.zy, gy: dqy.zy, np: n.zy, fx: sgn.x, w: w.x, nk: n.x, sw: (t) => t.zyx },
    { uv: q.xz, gx: dqx.xz, gy: dqy.xz, np: n.xz, fx: sgn.y, w: w.y, nk: n.y, sw: (t) => t.xzy },
    { uv: WP ? q.xy.add(select(WP.useX, vec2(0), WP.off)) : q.xy, gx: dqx.xy, gy: dqy.xy, np: n.xy, fx: sgn.z.negate(), w: w.z, nk: n.z, sw: (t) => t.xyz },
  ];
  let A = vec4(0), B = vec4(0), nn = vec3(0);
  for (const ax of AX) {
    const f = vec2(ax.fx, 1);
    const { a, b } = pbrTap(T, ax.uv.mul(f), ax.gx.mul(f), ax.gy.mul(f), li);
    const t2 = b.xy.mul(2).sub(1).mul(vec2(ax.fx, 1));
    const tz = sqrt(max(0.0, float(1).sub(dot(t2, t2))));
    const t3 = vec3(t2.add(ax.np), abs(tz).mul(ax.nk));
    nn = nn.add(ax.sw(t3).mul(ax.w));
    A = A.add(a.mul(ax.w));
    B = B.add(b.mul(ax.w));
  }
  const baseR = T.baseR.element(li).toVar();
  const ready = step(0.5, baseR.w).toVar();
  A = A.toVar();
  B = B.toVar();
  // (the large scale over the baked layer only: WebGL's lookup returns the mean colour unvaried until the layer is in)
  const V = pbrMacroVary({ a: A.xyz, r: B.z }, T, li, p, wN, q, dqx, dqy, scale);
  return {
    a: mix(baseR.xyz, V.a, ready).toVar(),
    h: mix(float(0.5), A.w, ready).toVar(),
    r: mix(float(0.85), V.r, ready).toVar(),
    m: B.w.mul(ready).toVar(),
    n: normalize(mix(n, normalize(nn.add(n.mul(1e-4))), ready)).toVar(),
    li,
    T,
  };
}

/** The PBR set's surface (render/pbr.js material + injectPBR 'mesh'): { color, rough, metal, normal (view), ao, mask }. */
export function pbrSurface(m, ctx) {
  const P = (k) => `userData.pbrUniforms.${k}.value`;
  const opts = m.userData?.pbrOpts ?? {};
  const space = opts.space === 'object' || opts.space === 'scaled' ? opts.space : 'world';
  const L = refF(P('uPbrLayer'));
  const scale = refF(P('uPbrScale'));
  let p, n, toView;
  if (space === 'world') {
    p = positionWorld;
    n = normalize(normalWorldGeometry);
    toView = worldToView;
  } else {
    p = space === 'scaled' ? varying(positionLocal.mul(modelScale)) : positionLocal;
    n = normalize(normalLocal);
    toView = (v) => normalize(cameraViewMatrix.mul(modelWorldMatrix.mul(vec4(v, 0))).xyz);
  }
  // (the walls' parallax by distance in the world's frame, FEAT-464)
  const eye = space === 'world' && WALL_DEPTHS.length ? { V: normalize(cameraPosition.sub(positionWorld)), D: length(cameraPosition.sub(positionWorld)) } : null;
  const s = pbrLookup(ctx, L, p, n, scale, null, eye);
  const metal = refF(P('uPbrMetal'));
  // (the relief's share: the material's normalScale, as injectPBR's mesh pbrMain)
  let w = { color: s.a, rough: s.r, metal: s.m, h: s.h, n: normalize(mix(n, s.n, refF(P('uPbrNrm')))) };
  // the weathering (dirt in the crevices and near the ground, moss on what faces up: render/tslPbr.js, WP-WGPU3D) and the
  // decals (streaks, damp, soot, moss in the joints, stage 2) on the world's point, before the tint, as WebGL's
  const weather = materialReference(P('uPbrWeather'), 'vec3');
  const pw = positionWorld, nw = normalize(normalWorldGeometry);
  const hasW = !!m.userData?.pbrUniforms?.uPbrWeather;
  if (hasW) {
    const above = pw.y.sub(refF(P('uPbrGroundY')));
    w = pbrWeather(w, s.T, s.li, pw, nw, float(1), above, weather.x, weather.y);
    w = pbrDecal(w, s.li, pw, nw, above, weather.z);
  }
  let out = {
    color: materialColor.mul(w.color).mul(refC(P('uPbrTint'))),
    rough: materialRoughness.mul(w.rough).mul(refF(P('uPbrRough'))),
    metal: select(metal.greaterThanEqual(0), metal, w.metal),
    h: s.h,
  };
  // the settled cover, as much as the material takes the dirt (stage 2)
  if (hasW) out = settleCover(out, pw, nw, min(1.0, weather.x));
  return {
    ...out,
    normal: toView(w.n),
    ao: mix(1.0, smoothstep(0.0, 0.7, s.h), s.T.info.element(s.li).x),
    mask: s.h.greaterThanEqual(refF(P('uPbrCut'))),
  };
}

/* ----------------------------------------------------------- the voxel surface ----------------------------------------------------------- */

/**
 * `?gpuSurf=` read (pure; WP-GPUWORLD3): the voxel surface draws one of its inputs as its albedo (see it with
 * `?gpuPost=show:albedo`): on (uPbrOn's step), ready (the corner's layer in this copy), tex (that layer's raw albedo
 * texel, mip 0, from above), a (the blended albedo before the vertex colour), vc (the vertex colour alone, as three
 * multiplies it in: it was 1 / vc × vc, always white, before the sixth pass), ids (the layer's index / the layers' count,
 * pure red where the index is out of range), tile (its tile / 8 m), k (the index in bands: red (k mod 4) / 3, green
 * (floor(k / 4) mod 4) / 3, blue floor(k / 16) / 2). → the name or null.
 */
export const SURF_DEBUG = ['on', 'ready', 'tex', 'a', 'vc', 'ids', 'tile', 'k'];
export function surfDebug(search = '') {
  const v = new URLSearchParams(search).get('gpuSurf');
  return SURF_DEBUG.includes(v) ? v : null;
}

/** render/worldSurface.js's surface (injectPBR 'voxel'): the triangle's three layers blended by weight and height. */
export function terrainSurface(ctx) {
  const ids = varying(attribute('aPbrIds', 'vec3')).setInterpolation('flat');
  const corner = attribute('aPbrCorner', 'float');
  const bw = varying(vec3(select(corner.lessThan(0.5), 1.0, 0.0), select(corner.greaterThan(0.5).and(corner.lessThan(1.5)), 1.0, 0.0), select(corner.greaterThan(1.5), 1.0, 0.0)));
  const misc = varying(attribute('aPbrMisc', 'vec4'));
  const on = refF('userData.surfaceU.uPbrOn.value');
  const p = positionWorld;
  const nw = normalize(normalWorldGeometry);
  // (the projections by the face where the smooth normal leans far off it: WebGL's pbrWN in pbrMain, as on what is left
  // of a terrace's riser, which the top projection stretched into streaks; WP-GPUWORLD3)
  const gN0 = cross(dFdx(p), dFdy(p)).toVar();
  const gl = length(gN0);
  const gN = gN0.div(max(gl, 1e-30)).mul(select(dot(gN0, nw).lessThan(0), float(-1), float(1))).toVar();
  const wn = select(gl.greaterThan(1e-12), normalize(mix(nw, gN, smoothstep(0.92, 0.7, dot(gN, nw)))), nw).toVar();
  // (each layer once: a corner of the same layer adds its weight to the first)
  const eq = (a, b) => abs(a.sub(b)).lessThan(0.5);
  const lw = vec3(
    bw.x.add(select(eq(ids.y, ids.x), bw.y, 0.0)).add(select(eq(ids.z, ids.x), bw.z, 0.0)),
    select(eq(ids.y, ids.x), float(0), bw.y.add(select(eq(ids.z, ids.y), bw.z, 0.0))),
    select(eq(ids.z, ids.x).or(eq(ids.z, ids.y)), float(0), bw.z),
  ).toVar();
  let a = vec3(0), h = float(0), r = float(0), mt = float(0), n = vec3(0), ks = float(0), T = null;
  // (a pane against its wall: a crisp edge by the corners' weights alone; the ground's layers by their height maps where
  // they meet, biased by how high each sits: render/tslPbr.js pbrHeightK, as WebGL's pbrHB, FEAT-335)
  const glass = isGlass(ids.x).or(isGlass(ids.y)).or(isGlass(ids.z)).toVar();
  const K = [];
  ['x', 'y', 'z'].forEach((c) => {
    const s = pbrLookup(ctx, ids[c], p, nw, float(1), wn);
    T = s.T;
    const k = pbrHeightK(lw[c], s.h, s.li, glass, s.T).toVar();
    K.push(k);
    a = a.add(s.a.mul(k));
    h = h.add(s.h.mul(k));
    r = r.add(s.r.mul(k));
    mt = mt.add(s.m.mul(k));
    n = n.add(s.n.mul(k));
    ks = ks.add(k);
  });
  ks = max(ks, 1e-30).toVar();
  a = a.div(ks).toVar();
  h = h.div(ks).toVar();
  r = r.div(ks);
  mt = mt.div(ks);
  n = normalize(n.div(ks).add(nw.mul(1e-5))).toVar();
  const onK = step(0.5, on).toVar();
  const li0 = int(ids.x.add(0.5));
  // (the weathering and the decals by the layer that shows most: WebGL's Ltop, the first of the largest weights)
  const Ltop = select(K[0].greaterThanEqual(K[1]).and(K[0].greaterThanEqual(K[2])), ids.x, select(K[1].greaterThanEqual(K[2]), ids.y, ids.z));
  const liTop = int(Ltop.add(0.5)).toVar();
  // the weathering (aPbrMisc: x the mesh's occlusion, y metres above the ground; render/tslPbr.js, WP-WGPU3D), the decals
  // on what stands up and the settled cover where no live patch lies (stage 2), then the wet: the order of WebGL's pbrMain
  let sv = pbrWeather({ color: a, rough: r, metal: mt, h, n }, T, liTop, p, nw, misc.x, misc.y, float(1), float(1));
  sv = pbrDecal(sv, liTop, p, nw, misc.y, float(1));
  // (the settled layer's colour as it is, not tinted by the voxel's: the vertex colour multiplies the albedo after this,
  // so the cover goes on the albedo × it and is divided by it again, as WebGL's pbrMain)
  const vc = max(vertexColor().rgb, vec3(0.05)).toVar();
  sv = settleCover({ ...sv, color: sv.color.mul(vc) }, p, nw, float(1), true);
  sv = { ...sv, color: sv.color.div(vc) };
  a = sv.color;
  r = sv.rough;
  mt = sv.metal;
  n = sv.n;
  // wet: a sheen, water standing in the hollows first
  const wet = misc.w;
  const pool = smoothstep(0.6, 1.0, wet.add(float(0.5).sub(h).mul(0.8)));
  r = mix(r, 0.12, wet).mul(float(1).sub(pool.mul(0.7)));
  n = normalize(mix(n, nw, pool));
  // under a roof the sky's light only through the openings (PBR_ROOF_GLSL; withRoof on the indirect light)
  const roofP = property('float', 'tsl_roof');
  // (?gpuSurf=: one of the surface's inputs as its albedo, for the lead's shots of the white quay: surfDebug)
  let color = mix(vec3(1), a, onK);
  const dbg = surfDebug(globalThis.location?.search ?? '');
  if (dbg) {
    const ready0 = step(0.5, T.baseR.element(li0).w);
    const tile0 = T.rows.element(li0).x;
    const tap = texture(T.A, p.xz.div(max(tile0, 1e-3))).depth(li0).level(0).rgb;
    const pick = {
      on: vec3(onK),
      ready: vec3(ready0),
      tex: tap,
      a,
      vc: vec3(1),
      ids: select(ids.x.lessThan(-0.5).or(ids.x.greaterThan(PBR_LAYERS.length - 0.5)), vec3(1, 0, 0), vec3(ids.x.div(PBR_LAYERS.length))),
      tile: vec3(tile0.div(8)),
      k: vec3(mod(float(li0), 4).div(3), mod(floor(float(li0).div(4)), 4).div(3), floor(float(li0).div(16)).div(2)),
    }[dbg];
    // (divided by the vertex colour, which three multiplies the albedo by after this: the albedo shown is the value itself;
    // vc: 1, so what is shown is the vertex colour three multiplies in)
    color = dbg === 'vc' ? pick : pick.div(vc);
  }
  return {
    color,
    rough: mix(float(0.85), r, onK),
    metal: mt.mul(onK),
    normal: worldToView(normalize(mix(nw, n, onK))),
    ao: mix(1.0, smoothstep(0.0, 0.7, h), T.info.element(li0).x.mul(on)).mul(mix(0.35, 1.0, misc.x)),
    pre: [[roofP, roofShare(ids, varying(attribute('aPbrRoof', 'float')))]],
    roof: roofP,
  };
}

/* -------------------------------------------------------- the people: skin and clothes -------------------------------------------------------- */

/**
 * (FEAT-337, WP-FARFACE) The far head's bake as a factor on its colour (operator/shader.js FAR_FACE_FRAG's): b { vId, vG, p (vObj),
 * B (uFarB: x0, 1/width, y1, 1/height), W (uFarW: weight, front z0, z1), tex (its holder, uFarT) }. 1 off the face's skin, out of
 * the window and before his bake is done (W.x 0).
 */
export function farFaceNode(b) {
  const fh = headL(b.p), B = b.B, W = b.W;
  const fu = vec2(fh.x.sub(B.x).mul(B.y), B.z.sub(fh.y).mul(B.w));
  const fb = liveTexture(b.tex, clamp(fu, 0.0, 1.0));
  const inBox = step(0.0, fu.x).mul(step(fu.x, 1.0)).mul(step(0.0, fu.y)).mul(step(fu.y, 1.0));
  const face = step(abs(b.vId.sub(1)), 0.5).mul(step(2.5, b.vG.x)).mul(step(b.vG.x, 3.5));
  const fw = W.x.mul(fb.a).mul(smoothstep(W.y, W.z, fh.z)).mul(inBox).mul(face);
  return mix(vec3(1), fb.rgb.mul(2), fw);
}

/**
 * The figure's surface (operator/shader.js 'shader:39', and its stand-in's 'shader:lite'): each part's procedural surface by its id,
 * the period clothes, the bare skin (render/tslFigure.js figureProcedural, render/tslSkin.js: WP-WGPU3C), the occlusion, the hit
 * flash; on the ICT head's material (m.userData.head) the head's look over it (render/tslFace.js faceSurface: the face's emotions,
 * eyes, make-up, teeth, the pores by region), on the body's the bones, veins, hands, body hair and wet skin (render/tslBody.js,
 * render/tslHand.js); the relief of all of it on the surface's own normal (tslSkin.js bumpNormal), the
 * red's normal before the pores' relief (n0: the skin's light), his clothes cut where a worn garment covers them (mask).
 */
export function figureSurface(m = null) {
  const vId = varying(attribute('aId', 'float')).setInterpolation('flat');
  // (WP-GPUNECKHAIR: the neck's creases' smooth share worked out in the vertex stage (render/tslBody.js neckCreaseAmps, as the
  // GLSL's NECK_CREASE_VERT) and carried in the spare components of vG's and vObj's varyings: no vertex output of its own)
  const NK = figureNeckPack(m);
  const vG = NK.vGN.xy;
  // (WP-GPUVARY: a vertex stage has 16 outputs, three's own take 6-8 of them (the TAA's velocity two): the occlusion, the cover
  // cut's skinned flag (shader.js vSk) and the baked curvature (tslSkin.js curvNode's aCurv) one vec4, figureVaryings)
  const vPk = figureVaryings();
  const vAO = vPk.x;
  const vUV = Fn((builder) => (builder.geometry?.hasAttribute?.('aUV') ? varying(attribute('aUV', 'vec2')) : vec2(0)))();
  // (the bind pose's point: the ICT head's rest (aRest) where his face moves it, else the position; shader.js vObj; one varying)
  const vObj = NK.vON.xyz;
  // (the creases' four: the fold's amount and phase (vG's zw), the chin's or the nape's amount (vObj's w), head-local y (affine in vObj))
  const vNk = vec4(NK.vGN.z, NK.vGN.w, NK.vON.w, headY(vObj));
  const U = (k) => arr4(`userData.U.${k}.value`);
  const hit = refF('userData.U.hit.value');
  const FP = figureProcedural({ vId, vG, vObj, vUV, vSk: vPk.y });
  // (WP-WGPU3E: the body's weather by region, its stains and extras, the tattoos' boxes and the trace chart, one array, one
  // buffer; the figure's own material only: its stand-in's GLSL has neither the weather's masks nor the tattoos by picture.
  // WP-WGPU3F: the ICT head's material too (the same program on WebGL: shader.js makeOperatorHeadMaterial), its face's three
  // arrays first in the same one array, tslFace.js faceRows)
  const FU0 = m?.userData?.U;
  const headM = !!m?.userData?.head;
  const full = !!FU0?.uWx && patchesOf(m).includes('shader:39');
  const WX = full ? weatherRows([...(headM ? faceRows(FU0) : []), ['uWx', FU0.uWx, 18], ['uWxS', FU0.uWxS, 18], ['uWxE', FU0.uWxE, 2], ['uTatP', FU0.tatP, 16], ...(FU0.uRv ? [['uRv', FU0.uRv, RIV_ROWS]] : [])]) : null;
  // (WP-RIVULETS: the rivulets' rows (uRv: sim/bodyWet.js rivuletFlow's phases and gate) in the same one array)
  const Rv = WX && FU0.uRv ? (i) => WX.node.element(i.add(WX.at.uRv)) : null;
  const skinK = FP.skin, tone = FP.tone;
  const pre = [[property('vec3', 'tsl_proc'), FP.run()]];
  const aoD = vAO.mul(vAO).mul(vAO.mul(-2).add(3));
  const flash = (c) => mix(c, vec3(0.75, 0.04, 0.02), hit.mul(0.5));
  const FU = m?.userData?.U;
  let col = FP.color, sr = FP.rough, metal = FP.metal, h = FP.h, em = FP.em, rh = null;
  // (FEAT-455: the skin's oil, the specular's factor: render/skinLook.js; the face's regions' over the body's base on the ICT head)
  let oil = FP.oil;
  // (WP-GPUTEETH2: the body's sculpted head's close-up teeth, render/tslTeeth.js: uTE and uTP one array, read by the vertex
  // stage's placing (teethPlaceNode, put in by nodeMaterialFor) and their surface here; the ICT head's own are all 0, his
  // kit has none: neither)
  const TT = FU?.uTE && FU?.uTP && !m.userData.head && !m.userData.kit ? teethRows(FU) : null;
  if (FU && m.userData.head) {
    // (WP-HEADGPU) the ICT head's look: its fragment's top works it out (pre), the slots read its results
    const F = faceSurface(FU, { color: col, rough: sr, metal, vId, vG, tone, p: vObj, uv: vUV, W: WX, nk: vNk });
    pre.push([property('vec3', 'tsl_face'), F.run()]);
    col = F.color;
    sr = F.rough;
    metal = F.metal;
    h = h.add(F.h);
    em = em.add(F.em);
    oil = oil.mul(F.oil);
    // (WP-SCARGPU: skinShader.js SKIN_AFTER's skinDetail over the face's look, as on WebGL, where his head's program is his body's
    // (shader.js makeOperatorHeadMaterial: the same uSkL, uSkM, uScA, uScB): the age's blotches and drier skin over the face's
    // scars too, the neck's cords, a wound or bruise at his head (render/tslBody.js skinMarksNode); the arms' veins not: none here)
    if (FU.uScA && FU.uScB && FU.uSkL && FU.uSkM) {
      const SkR = FU.uSkR ? U('uSkR') : vec4(0);
      const Hd = FU.uHd ? U('uHd') : vec4(0);
      // (WP-GPUVEINS: skinDetail's relief and veins first, as the GLSL orders them: the bones and veins through the skin of the
      // head's own region (render/skinRelief.js lines whose region its aG.x 3.25 is within .5 of, as bodyRelief's range: none in
      // skinRelief.json today, the clavicles and the neck's foot being the trunk's), then the external jugular down the neck's
      // side (render/tslBody.js skinVeinsNode head: by uSkL.x or the neck's strain uVn.z); their heights into both normals)
      let vh = null;
      if (FU.uSkR && HEAD_RELIEF.length) {
        const R = skinReliefNode(HEAD_RELIEF, vObj, vG.x, SkR);
        const on = skinK.mul(step(1e-4, SkR.x.add(SkR.y).add(SkR.z).add(SkR.w)));
        vh = R.h.mul(on);
        col = mix(col, col.mul(vec3(...RELIEF_TINT)), clamp(R.v.div(RELIEF_VEIN_H), 0.0, 1.0).mul(on).mul(0.5));
      }
      if (FU.uVn) {
        const V = skinVeinsNode({ color: col, rough: sr }, { p: vObj, vG, SkL: U('uSkL'), Vn: U('uVn'), SkM: U('uSkM'), SkR, head: true });
        col = mix(col, V.color, skinK);
        vh = vh ? vh.add(V.h.mul(skinK)) : V.h.mul(skinK);
      }
      const M = skinMarksNode({ color: col, rough: sr }, { p: vObj, vG, SkL: U('uSkL'), SkM: U('uSkM'), SkR, Hd });
      pre.push([M.color, M.run()]);
      col = mix(col, M.color, skinK);
      sr = mix(sr, M.rough, skinK);
      // (the tendons' height into both normals, the GLSL's sh and shM: the red's normal, n0, by them)
      rh = vh ? vh.add(M.hr.mul(skinK)) : M.hr.mul(skinK);
      h = h.add(M.h.mul(skinK)).add(rh);
    }
    // (WP-AGESKIN3: the wrinkles' relief in the red's normal too, faceSurface's hr (already in h): the GLSL's shM; without it each
    // line's side away from the light a red stripe, the side towards it a bluish-white one)
    rh = rh ? rh.add(F.hr) : F.hr;
    // (WP-WGPU3F: a wet face, skinShader.js wxSurf's wet skin under the weather's masks (uSkM.y): darker, glossier, sweat's sheen,
    // the beads and rivulets (render/tslBody.js wetSkinNode, as on the body's material: before the rest of wxSurf, in after()))
    if (WX && FU.uSkM) {
      const W = WX.node.element(int(wxRegionNode(vObj, vG).add(0.5)).add(WX.at.uWx));
      const on = skinK.mul(select(U('uSkM').y.greaterThan(0.5), float(1), float(0)));
      const Wt = wetSkinNode({ color: col, rough: sr }, { p: vObj, vG, W, Rv });
      col = mix(col, Wt.color, on);
      sr = mix(sr, Wt.rough, on);
      h = h.add(Wt.h.mul(on));
    }
    // (FEAT-337, WP-FARFACE: his far rung's material, shader.js makeOperatorFarHeadMaterial: his own far-face bake over his face's
    // skin, as the GLSL's FAR_FACE_FRAG: head-local x, y in its window (uFarB), its rgb a ratio halved, by its cover, uFarW.x and
    // towards the front; the picture his (uFarT: operator/farFace.js), one program for every figure's far head)
    if (m.userData.farFace && FU.uFarT) col = col.mul(farFaceNode({ vId, vG, p: vObj, B: U('uFarB'), W: U('uFarW'), tex: FU.uFarT }));
  } else {
    // (its p the bind place, vObj: the body's position, one varying for all of them, WP-GPUVARY)
    // (WP-SKINTONE: blushing's neck the blood's map's, in his pigments' colour: render/tslSkin.js pigmentColor)
    // (WP-GPUMARKS2: the neck's creases as the head turns, operator/neckShade.js: render/tslBody.js neckCreaseNode)
    if (FU?.uFE) {
      const C = neckCreaseNode(NK.FE, vNk);
      col = col.mul(float(1).sub(C.dark.mul(skinK)));
      h = h.sub(C.depth.mul(skinK));
    }
    // (FEAT-379: the bones and veins through his bare skin, operator/skinShader.js skinDetail's bodyRelief: render/skinRelief.js)
    if (FU?.uSkR) {
      const rk = U('uSkR');
      const on = skinK.mul(step(1e-4, rk.x.add(rk.y).add(rk.z).add(rk.w)));
      const R = skinReliefNode(RELIEF_FEATURES, vObj, vG.x, rk);
      rh = R.h.mul(on);
      col = mix(col, col.mul(vec3(...RELIEF_TINT)), clamp(R.v.div(RELIEF_VEIN_H), 0.0, 1.0).mul(on).mul(0.5));
    }
    // (WP-GPUMARKS: the arms' own veins and the jugular, skinDetail's armVeins: render/tslBody.js skinVeinsNode, uSkL, uVn)
    if (FU?.uSkL && FU?.uVn) {
      const SkR = FU.uSkR ? U('uSkR') : vec4(0);
      const Hd = FU.uHd ? U('uHd') : vec4(0);
      const V = skinVeinsNode({ color: col, rough: sr }, { p: vObj, vG, SkL: U('uSkL'), Vn: U('uVn'), SkM: U('uSkM'), SkR, Hd });
      col = mix(col, V.color, skinK);
      const vh = V.h.mul(skinK);
      rh = rh ? rh.add(vh) : vh;
      // (WP-GPUMARKS2: the tendons, the age's blotches, the scars, wounds and bruises in uScA, uScB: render/tslBody.js skinMarksNode)
      if (FU.uScA && FU.uScB) {
        const M = skinMarksNode({ color: col, rough: sr }, { p: vObj, vG, SkL: U('uSkL'), SkM: U('uSkM'), SkR, Hd });
        pre.push([M.color, M.run()]);
        col = mix(col, M.color, skinK);
        sr = mix(sr, M.rough, skinK);
        h = h.add(M.h.mul(skinK));
        rh = rh.add(M.hr.mul(skinK));
      }
    }
    // (FEAT-378: the hands sculpted, render/tslHand.js: the nails' polish, the back of the hand's bones, tendons and veins)
    const H = FU ? handSurface({ color: col, rough: sr, vId, vG, p: vObj, uv: vUV }) : null;
    if (H) {
      col = H.color;
      sr = H.rough;
      h = h.add(H.h);
    }
    if (rh) h = h.add(rh);
    // (FEAT-379 stage 2: the body hair and wet skin, render/tslBody.js as render/bodySkin.js's GLSL: the hair, then the weather's wet
    // on the bare skin, its region's wet and sweat (uWx: one array, one buffer); the heights into the relief)
    if (FU?.uBH && FU?.uWx) {
      // (WP-HAIRZONE4: the trace chart's rows the body hair's chart is read by: the weather's one array's (WX), else after uWx's)
      const W0 = WX ? null : vec4s(FU.uWx, 18, [[FU.uWx, 18], ...(FU.uRv ? [[FU.uRv, RIV_ROWS]] : []), [{ value: TRACE_ROWS }, TRACE_ROWS.length / 4]]);
      const W = WX ? WX.node.element(int(wxRegionNode(vObj, vG).add(0.5)).add(WX.at.uWx)) : W0.element(int(wxRegionNode(vObj, vG).add(0.5)));
      const BH = U('uBH'), BH2 = U('uBH2');
      const hairOn = skinK.mul(step(1e-4, BH.x.add(BH.y).add(BH.z).add(BH.w).add(BH2.x)));
      // (WP-HAIRZONE4: his body hair's chart, uBhM: operator/bodyHairMaskFig.js binds his own or the default; read at level 0)
      const bhm = { get value() { return FU.uBhM?.value ?? defaultChartTexture(); } };
      const CA = WX ? WX.node : W0, c0 = WX ? WX.at.chart : W0.at[W0.at.length - 1];
      const chart = { tap: (uvN) => liveTexture(bhm, uvN, (v, uu) => texture(v, uu, float(0))), row: (j, k) => CA.element(j.mul(5).add(c0 + k)) };
      // (WP-HAIRCOLD: raised by the chill's goose bumps, uSkM.w, as the WebGL path)
      const T = bodyHairNode({ color: col, rough: sr }, { p: vObj, vG, BH, BH2, hair: U('uHair'), W, uv: vUV, chart, SkM: FU.uSkM ? U('uSkM') : null });
      col = mix(col, T.color, hairOn);
      sr = mix(sr, T.rough, hairOn);
      const Wt = wetSkinNode({ color: col, rough: sr }, { p: vObj, vG, W, Rv: Rv ?? (W0 && FU.uRv ? (i) => W0.element(i.add(18)) : null) });
      col = mix(col, Wt.color, skinK);
      sr = mix(sr, Wt.rough, skinK);
      h = h.add(T.h.mul(hairOn)).add(Wt.h.mul(skinK));
    }
    // (WP-GPUTEETH2: the close-up teeth's enamel and gums, faceTeeth.js TEETH_FRAG_SURF: id 22 with aUV.x > 1.5)
    if (TT) {
      const C = teethCloseSurface(TT, vUV);
      const on = isCloseTeeth(vId, vUV);
      // (WP-GPUDERIV: the body's look worked out before the selects, at the fragment's top (pre): a select of a long value is an
      // if/else in WGSL, which put its fwidth and implicit taps (the hand's fine fade, the veins' tsl_bsVn) in non-uniform control
      // flow, and each select a copy of them; the selects now read these once)
      const base = [['vec3', col], ['float', sr], ['float', metal], ['vec3', em], ['float', h]].map(([t, v], i) => {
        const p = property(t, `tsl_tb${i}`);
        pre.push([p, v]);
        return p;
      });
      [col, sr, metal, em, h] = base;
      col = select(on, C.color, col);
      sr = select(on, C.rough, sr);
      metal = select(on, C.metal, metal);
      em = select(on, C.em, em);
      h = select(on, float(0), h);
    }
  }
  // (what shader.js lays over the surface after it: the painted hair line, the tattoo, the mud)
  const wx = WX && { W: WX, tr: traceLookups(FU0.uTr), on: arr4('userData.U.uTrOn.value'), tatN: refF('userData.U.tatN.value'), tatTex: FU0.tatTex, up: upOf() };
  pre.push([property('vec3', 'tsl_after'), FP.after(col, sr, wx)]);
  // the relief (shader.js: normal = bumpN(sh × 1.4); the red's by the bones', veins' and tendons' alone, RED_H)
  const N0 = surfaceNormalView();
  return {
    color: flash(FP.ac.mul(mix(1.0, aoD, 0.45))),
    rough: FP.ar,
    metal,
    normal: bumpNormal(h.mul(BUMP_K), N0),
    n0: rh ? bumpNormal(rh.mul(RED_K), N0) : N0,
    em: (wx ? em.add(FP.ae) : em).mul(aoD).add(vec3(0.5, 0.02, 0.01).mul(hit).mul(0.35)),
    ao: aoD,
    sheen: FP.sheen,
    skin: skinK,
    oil,
    // (WP-GPUTEETH2: the painted strip and the close-up teeth cross-faded by WebGL's dither on uTE[33].w, render/tslTeeth.js;
    // a close-up part where the teeth do not show cut, never drawn unplaced)
    mask: FU?.uTE ? FP.mask.and(teethFadeNode({ vId, vUV })) : FP.mask,
    teeth: TT,
    curv: vPk.zw,
    pre,
  };
}

/**
 * (WP-GPUVARY) The figure's packed varying: x his occlusion (aAO), y the cover cut's flag (shader.js vSk: 1 on a skinned mesh
 * whose skinWeight.y is not the hung kit's -1), zw the baked curvature's table row and thinness (aCurv: tslSkin.js curvRow, the
 * fallback's row and 0 without it).
 * One vec4 for what were three outputs (a vec4 of skinWeight among them): his program's vertex stage under WebGPU's 16 outputs
 * (docs/engine/rendering/renderer-core.md "16 vertex outputs", test/gpuVaryings.test.js).
 */
function figureVaryings() {
  return Fn((builder) => {
    const G = builder.geometry;
    const ao = attribute('aAO', 'float');
    const sk = G?.hasAttribute?.('skinWeight') ? select(attribute('skinWeight', 'vec4').y.lessThan(-0.5), float(0), float(1)) : float(0);
    // (WP-GPUNECKHAIR: z the pre-integrated table's row for the curvature, worked out here: tslSkin.js curvRow, the GLSL's A6_VERT)
    const cv = G?.hasAttribute?.('aCurv') ? attribute('aCurv', 'vec2') : vec2(0, 0);
    // (WP-SKINTONE: the curvature at least preIntegrated.noSss without the SSS pass, as the GLSL's)
    return varying(vec4(ao, sk, curvRow(cv.x, noSssFloor()), cv.y));
  })();
}
/**
 * (WP-GPUNECKHAIR) The figure's varyings with the neck's creases packed in: vGN (aG, the fold's amount and its lines' phase), vON
 * (the bind place: the ICT head's rest (aRest) where his face moves it, else the position; shader.js vObj; the chin's or the nape's
 * amount), both vec4, each one vertex output as the vec2 and vec3 they were; FE the material's uFE (null without it: the creases'
 * share 0). render/tslBody.js neckCreaseAmps (the GLSL's NECK_CREASE_VERT) is worked out in the vertex stage.
 */
function figureNeckPack(m) {
  const FE = m?.userData?.U?.uFE ? arr4('userData.U.uFE.value') : null;
  const g = attribute('aG', 'vec2');
  const rest = Fn((builder) =>
    builder.geometry?.hasAttribute?.('aRest') ? select(g.x.greaterThan(3.1).and(g.x.lessThan(3.5)), attribute('aRest', 'vec3'), attribute('position', 'vec3')) : attribute('position', 'vec3'),
  )();
  const nk = FE ? neckCreaseAmps(FE, rest) : vec4(0);
  return { FE, vGN: varying(vec4(g, nk.x, nk.y)), vON: varying(vec4(rest, nk.z)) };
}
/** (WP-GPUVARY) The surface's world up from the view normal's varying (shader.js wxSurf's transformDirectionByInverseViewMatrix(vNormal).y), not one more varying (three's normalWorldGeometry). */
/**
 * (WP-GPUVEINS) The relief's lines on the ICT head's material: those whose region its aG.x (3.25, operator/ictHead.js ICT_AG)
 * is within .5 of, as the GLSL's bodyRelief picks them by its range (render/skinRelief.js reliefGLSL). None today.
 */
const HEAD_RELIEF = RELIEF_FEATURES.filter((f) => Math.abs(3.25 - f.region) < 0.5);
const upOf = () => normalize(vec4(normalViewGeometry, 0).mul(cameraViewMatrix).xyz).y;

/**
 * operator/clothFigure.js clothMaterial ('clothFigure:157'): the garment's holes, print, fabric (the scan or the weave, the
 * wrinkles, the seams), his weather by region and his trace map, its roughness, relief, specular AA and sheer light
 * (render/tslCloth.js clothNode, WP-WGPU3E); then the library's look over it (render/materials.js MAT_FRAG, after it on WebGL too).
 */
export function clothSurface(base, m) {
  const c = clothNode(m, base);
  return m.userData?.matU ? matSurface(c) : c;
}

/* --------------------------------------------------------------- the sea --------------------------------------------------------------- */

// (the open sea's waves, the shore's wave, the swash, the foam and the mirror: render/tslShore.js, WP-WGPU3B)
export { seaWaves };
const seaMaterial = (m) => (m.userData.seaU ? seaNode(m, convert(m)) : convert(m));

/* ---------------------------------------------------------------- the sky ---------------------------------------------------------------- */

/**
 * render/sky.js's dome: the gradient, under the horizon, the sun's glow and the sunset's band, the physical sky (the LUT) by
 * day, the Milky Way, its disc and an eclipse over it, lightning, under the sea (tslFx.js skyPhysical: WP-HEADGPU).
 */
export function skyMaterial(m) {
  const U = m.uniforms;
  const R = (k, t) => reference('value', t, U[k]);
  const zen = R('uZenith', 'color'), hor = R('uHorizon', 'color'), glow = R('uGlow', 'color'), glowK = R('uGlowK', 'float');
  const sunDir = R('uSunDir', 'vec3'), sunCol = R('uSunCol', 'color'), sunDisc = R('uSunDisc', 'float'), flash = R('uFlash', 'float');
  const under = R('uUnder', 'vec4'), sunR = R('uSunR', 'float');
  const d = normalize(varying(positionLocal));
  const h = d.y;
  let col = mix(hor, zen, pow(smoothstep(0.0, 1.0, max(h, 0.0)), 0.55));
  col = mix(col, hor.mul(0.7), smoothstep(0.0, -0.25, h));
  const c = max(dot(d, sunDir), 0.0);
  const hd = normalize(d.xz.add(1e-5)), hs = normalize(sunDir.xz.add(1e-5));
  const side = max(dot(hd, hs), 0.0);
  const band = pow(side, 2.5).mul(exp(abs(h).mul(-7.0)));
  col = mix(col, glow, clamp(glowK.mul(band.mul(0.75).add(pow(c, 6.0).mul(0.6))), 0.0, 0.9));
  col = col.add(glow.mul(glowK).mul(pow(c, 90.0)).mul(0.6));
  // the physical sky by day (render/atmosphere.js's sky-view LUT), the Milky Way by night
  const P = U.uSkyLut ? skyPhysical(U) : null;
  if (P) col = P.milky(P.lut(col, d, h), d, h);
  // the sun's disc, its limb darker; in an eclipse the moon's disc over it, the corona
  const sr = normalize(cross(sunDir, select(abs(sunDir.y).lessThan(0.99), vec3(0, 1, 0), vec3(1, 0, 0))));
  const su = cross(sr, sunDir);
  const q = vec2(dot(d, sr), dot(d, su)).div(sunR);
  const r = length(q);
  const disc = select(c.greaterThan(0.9), smoothstep(1.03, 0.97, r), float(0));
  const cover = P ? P.cover(q, sr, su, c) : float(0);
  col = col.add(sunCol.mul(sunDisc).mul(disc).mul(sqrt(max(0.0, float(1).sub(r.mul(r)))).mul(0.45).add(0.55)).mul(float(1).sub(cover)).mul(4.0));
  if (P) col = P.eclipse(col, q, r, c, h, cover);
  // the clouds it looks through: the flat layer (render/clouds.js flatCloud; the volume's stand-in on this path)
  if (U.uCloudCover) col = skyClouds(U, col, d);
  col = mix(col, vec3(0.72, 0.8, 1.0), flash);
  col = mix(col, under.xyz.mul(mix(0.22, 1.3, smoothstep(-0.75, 0.4, h))), select(under.w.greaterThan(0), under.w, float(0)));
  const n = new MeshBasicNodeMaterial({ side: THREE.BackSide, depthWrite: false, fog: false });
  n.name = 'tsl:sky';
  n.colorNode = col;
  // (on the far plane, as the dome's own vertex shader: p.xyww)
  const clip = cameraProjectionMatrix.mul(modelViewMatrix).mul(vec4(positionLocal, 1));
  n.vertexNode = vec4(clip.x, clip.y, clip.w, clip.w);
  return n;
}

/* ------------------------------------------------------------ the dispatcher ------------------------------------------------------------ */

/** The base { color, rough, metal } of a classic material: three's own reads (its colour, map, roughness, metalness). */
const baseOf = () => ({ color: materialColor, rough: materialRoughness, metal: materialMetalness });

const TYPES = { rough: 'float', metal: 'float', normal: 'vec3', ao: 'float', em: 'vec3', sheen: 'vec3', opacity: 'float' };
const SLOT = { rough: 'roughnessNode', metal: 'metalnessNode', normal: 'normalNode', ao: 'aoNode', em: 'emissiveNode', sheen: 'sheenNode', opacity: 'opacityNode' };
/**
 * The surface's nodes on the material, worked out once: the colour's slot is one function (built first, at the top of
 * the fragment) that also puts the roughness, metalness, normal and occlusion into named properties the other slots
 * read, and discards a cut-out. (Each slot built on its own repeated the whole lookup: three builds the normal in a
 * sub-build of its own; a PBR lookup was four times over, 72 texture reads a pixel instead of 18.)
 */
function apply(n, s) {
  const keys = Object.keys(SLOT).filter((k) => s[k]);
  const props = Object.fromEntries(keys.map((k) => [k, property(TYPES[k], `tsl_${k}`)]));
  const color = s.color ?? materialColor;
  const prep = Fn(() => {
    for (const [p, v] of s.pre ?? []) p.assign(v);
    for (const k of keys) props[k].assign(s[k]);
    if (s.mask) If(s.mask.not(), () => Discard());
    return color;
  });
  n.colorNode = prep();
  for (const k of keys) n[SLOT[k]] = props[k];
  return n;
}

/**
 * The node material a classic material is drawn with on the WebGPU path, or null where three's own conversion is all
 * there is (no patch, or none ported). env: { ctx } (the PBR layers' copies; null: the PBR sets drawn untextured).
 */
export function nodeMaterialFor(m, env = {}) {
  const P = portOf(m);
  const ctx = env.ctx ?? null;
  switch (P.via) {
    case 'node':
    case 'none':
      return null;
    case 'hidden':
      return hiddenMaterial();
    case 'tsl:sky':
      return skyMaterial(m);
    case 'tsl:sea':
      return seaMaterial(m);
    case 'tsl:particles':
      return particleMaterial(m);
    case 'tsl:moon':
      return moonMaterial(m);
    case 'tsl:smoke':
      // (its THREE.Points are drawn as sprites by the renderer's object hook: tslFx.js pointsAsSprites)
      return hiddenMaterial();
    case 'three':
      return null;
  }
  const n = convert(m);
  if (!n) return hiddenMaterial();
  n.name = `${m.name || m.type} (${P.via})`;
  if (P.via === 'tsl:hair') return hairCardNode(m, n);
  // (the groom's shells and older lock cards: render/tslGroom.js, WP-GPUSHELLS)
  if (P.via === 'tsl:shells') return groomShellNode(m, n);
  if (P.via === 'tsl:locks') return groomLockNode(m, n);
  if (P.via === 'tsl:coat') return coatCardNode(m, n, m.userData.coat?.strands ?? 8);
  // (the creatures' fur shells and the feathers' cards: render/tslFur.js, WP-WGPU3A)
  if (P.via === 'tsl:fur') return furShellNode(m, n, P.patches.includes('animals:56') ? 'animal' : 'dog');
  // (the hoofed beasts' and the fox's hide shells: render/tslBeastShell.js, WP-BEASTSHELL)
  if (P.via === 'tsl:beast') return beastShellNode(m, n);
  // (the apes' and monkeys' coat: their skin and shells of hair, render/tslApeShell.js, WP-APESHELL)
  if (P.via === 'tsl:ape') return apeShellNode(m, n);
  if (P.via === 'tsl:feathers') return featherCardNode(m, n, (s) => (m.userData?.matU ? matSurface(s) : s));
  if (P.via === 'tsl:eye') return eyeNode(m, n);
  if (P.via === 'tsl:figure') {
    // (the cloth's sheen per part, shader.js sSheen, on the physical material's sheen; the stand-in's standard material has none)
    const f = figureSurface(m);
    if (!n.isMeshPhysicalNodeMaterial) delete f.sheen;
    // (what the skin's light reads, worked out at the fragment's top: render/tslSkin.js skinDirect, skinIndirect)
    const skinP = property('float', 'tsl_skin'), n0P = property('vec3', 'tsl_n0'), curvP = property('vec2', 'tsl_curv'), aoP = property('float', 'tsl_aoD');
    const oilP = property('float', 'tsl_oil');
    apply(n, { ...f, pre: [...f.pre, [skinP, f.skin], [n0P, f.n0], [curvP, f.curv], [aoP, f.ao], [oilP, f.oil]] });
    // (WP-MOUTHGPU: the mouth's inside and teeth lit through the lips, faceRig.js FACE_VERT's mouthLight turn: render/tslFace.js;
    // WP-GPUNECKHAIR: the neck moved by the head's turn before skinning, the sculpted head's and the trapezius: tslBody.js neckMoveNode)
    // (WP-GPUTEETH2: and the sculpted head's close-up teeth placed on the arch, faceTeeth.js TEETH_VERT: render/tslTeeth.js)
    const nk = m.userData?.U?.uFE ? neckMoveNode(arr4('userData.U.uFE.value')) : null;
    const tp = f.teeth ? teethPlaceNode(f.teeth) : null;
    withMouthLight(n, nk || tp ? () => (nk?.(), tp?.()) : null);
    // (WP-SKIN8: its skin's specular and mask written for the SSS on high and ultra, render/tslSkinSSS.js skinSpecNode)
    n.userData.skinSSS = true;
    // (WP-SKINTONE: his own pre-integrated table (uPreInt: his melanin's step) and the light through tinted by his pigments)
    const U0 = m.userData?.U, preTex = U0?.uPreInt ? liveTexture(U0.uPreInt, vec2(0), (v, uu) => texture(v, uu, float(0))) : null;
    const tr = U0?.uHb ? transmitTint(curvP.y) : null;
    const lit = { probe: true, caustic: causticOn(m), skin: { mask: skinP, n0: n0P, curv: curvP, ao: aoP, oil: oilP, wrap: RULES.look.skin.wrap, preTex, tr } };
    // (WP-MOUTHGPU2: human.html &mouthDbg=albedo|normal|light|indirect|ao|id, the ICT head shown as one input of its light)
    return litWith(n, m.userData?.head ? withMouthDebug(n, mouthDebugMode(), { ao: aoP }, lit) : lit);
  }
  if (P.via === 'tsl:terrain') {
    if (!ctx) return n;
    env.wantAll?.();
    const t = terrainSurface(ctx);
    // (the roof's light after the probes, the clouds and three's occlusion on the indirect light, as WebGL's after its aomap chunk)
    return withRoof(litWith(apply(n, t), { cloud: true, probe: true, caustic: causticOn(m) }), t.roof);
  }
  let s = baseOf();
  if (P.patches.includes('pbr:1232') && ctx) {
    if (m.userData?.pbr) ctx.want?.(m.userData.pbr);
    env.fill?.();
    s = pbrSurface(m, ctx);
  }
  if (P.via === 'tsl:cloth') s = clothSurface(s, m);
  else if (P.patches.includes('mat') && m.userData?.matU) s = matSurface(s);
  // (a placed copy's vertex paint over it: moss, dirt, damp, soot, FEAT-367)
  if (P.patches.includes('vpaint')) s = vertexPaintSurface(s, m);
  // (a lighter rung's detail baked from the full mesh: its normal, occlusion, colour and wear, its parallax close, FEAT-464)
  if (P.patches.includes('lodBake')) s = lodBakeSurface(s, m);
  // (the settled dust's live layer: lifted by its thickness, seen as thick as it is, WP-GPUWORLD3)
  if (P.patches.includes('dustLayer') && m.userData?.dustU) s = dustSurface(s, n, m.userData.dustU);
  // (the islands round the zone: cut out over the zone, coloured by height and slope, WP-GPUWORLD3)
  if (P.patches.includes('archipelago:98') && m.userData?.archU) s = archSurface(s, m.userData.archU);
  // the clouds' shadow where the WebGL patch has it (render/clouds.js addCloudShadow: gpuPath.json cloudShadow), the probes
  return litWith(apply(n, s), { cloud: cloudShadowed(P.patches), probe: true, caustic: causticOn(m) });
}

/**
 * The settled dust's live layer (render/dustLayer.js dustPatch, its GLSL in TSL; WP-GPUWORLD3): each vertex lifted by
 * U.lift and the thickness there (tDustT, √ coded, × uDustP.x mm, × uDustP.y m a mm), its colour by a grain finer than a
 * cell, its opacity 1 − e^(−t × (0.8 + 0.4 grain) / uDustF.x) × uDustF.y, and cut under 0.01. Unported, three's plain
 * conversion drew the layer's plaster opaque and unlifted over the whole patch: the harbour's quay white, its own surface
 * showing through in streaks where the two fought for the depth. The slope's lighting (the GLSL's objectNormal) is left out.
 * U: material.userData.dustU (the patch's uniforms and lift). → the surface, n's position and opacity set.
 */
export function dustSurface(s, n, U) {
  const P = reference('value', 'vec4', U.uDustP);
  const F = reference('value', 'vec4', U.uDustF);
  const uv0 = attribute('aDustUv', 'vec2');
  const tv = texture(U.tDustT.value, uv0).level(0).r;
  const tV = tv.mul(tv).mul(P.x);
  n.positionNode = positionLocal.add(vec3(0, float(U.lift ?? 0).add(tV.mul(P.y)), 0));
  const t = varying(tV);
  const g = varying(uv0).mul(F.zw);
  const dustH = (q) => {
    let p = fract(q.mul(vec2(0.1031, 0.103)));
    p = p.add(dot(p, p.yx.add(33.33)));
    return fract(p.x.add(p.y).mul(p.x));
  };
  const grain = dustH(floor(g.mul(6.0))).mul(0.5).add(dustH(floor(g.mul(23.0))).mul(0.5)).toVar();
  const a = float(1).sub(exp(t.negate().mul(grain.mul(0.4).add(0.8)).div(F.x))).mul(F.y);
  n.opacityNode = a;
  const mask = s.mask ? s.mask.and(a.greaterThanEqual(0.01)) : a.greaterThanEqual(0.01);
  return { ...s, color: vec3(s.color ?? materialColor).mul(grain.mul(0.28).add(0.86)), mask };
}

/**
 * The island group's terrain round the zone (render/archipelago.js 'archipelago:98', its GLSL in TSL; WP-GPUWORLD3): cut
 * out over the zone's box and the area beside's (uZone, uZone2: its voxels are the ground there), coloured as the GLSL by
 * the height over the sea and the slope: the sea floor's sand with coral heads, beaches, grass, rock where steep or high,
 * ash on the cones, snow by uSnowCover. Unported, three's plain conversion drew it white and uncut: a sheet through the
 * zone at its ground's height, z-fighting with it (the harbour's white quay, its streaks). Not yet: the photographed
 * textures and their normals (uPhotoOn), the water's tint over the sea floor (addUnderwater).
 * U: material.userData.archU. → the surface.
 */
export function archSurface(s, U) {
  const z1 = reference('value', 'vec4', U.uZone);
  const z2 = reference('value', 'vec4', U.uZone2);
  const sea = reference('value', 'float', U.uSea);
  const snow = reference('value', 'float', U.uSnowCover);
  const p = positionWorld;
  const N = normalize(normalWorldGeometry).toVar();
  const inBox = (z) => p.x.greaterThan(z.x).and(p.x.lessThan(z.z)).and(p.z.greaterThan(z.y)).and(p.z.lessThan(z.w));
  const keep = inBox(z1).or(inBox(z2)).not();
  const ht = p.y.sub(sea).toVar();
  const steep = float(1).sub(N.y);
  const hash = (q) => fract(sin(dot(q, vec2(127.1, 311.7))).mul(43758.5453));
  const noise = (q) => {
    const i = floor(q), f = fract(q);
    const u = f.mul(f).mul(vec2(3.0).sub(f.mul(2.0)));
    return mix(mix(hash(i), hash(i.add(vec2(1, 0))), u.x), mix(hash(i.add(vec2(0, 1))), hash(i.add(vec2(1, 1))), u.x), u.y);
  };
  const sandC = vec3(0.62, 0.55, 0.4), grassC = vec3(0.1, 0.16, 0.05), rockC = vec3(0.24, 0.22, 0.2), ashC = vec3(0.07, 0.065, 0.06);
  const coral = smoothstep(0.58, 0.78, noise(p.xz.div(6.0)).mul(0.65).add(noise(p.xz.div(1.7)).mul(0.35))).mul(smoothstep(-9.0, -1.5, ht));
  const under = mix(sandC, vec3(0.26, 0.22, 0.18).mul(noise(p.xz.mul(1.3)).mul(0.5).add(0.75)), coral.mul(0.65));
  const beach = float(1).sub(smoothstep(1.2, 2.6, ht));
  const rocky = smoothstep(0.35, 0.6, steep).add(smoothstep(55.0, 90.0, ht));
  let land = mix(grassC, sandC, beach);
  land = mix(land, rockC, clamp(rocky, 0, 1).mul(float(1).sub(beach)));
  land = mix(land, ashC, smoothstep(45.0, 70.0, ht).mul(smoothstep(0.25, 0.45, steep)).mul(0.6));
  let col = select(ht.lessThan(0), under, land);
  col = mix(col, vec3(0.9, 0.92, 0.95), snow.mul(smoothstep(0.5, 0.85, N.y)).mul(smoothstep(0.4, 1.6, ht)));
  return { ...s, color: col, mask: s.mask ? s.mask.and(keep) : keep };
}

/** Whether the caustics light it (render/tslCaustics.js, FEAT-370): opaque, not a water's own surface (userData.noCaustics), as WebGL's OPAQUE and CA_SKIP. */
export const causticOn = (m) => !m?.transparent && !m?.userData?.noCaustics;

/** Whether a material's patches lay the clouds' shadow over its light (gpuPath.json cloudShadow: the patches that call addCloudShadow). */
export const cloudShadowed = (patches) => patches.some((p) => RULES.cloudShadow.includes(p));

/**
 * The hook (render/view.js, the WebGPU path): every classic material three builds goes through nodeMaterialFor first;
 * a failure there falls back to three's conversion (counted), a material three cannot convert is not drawn.
 */
export function installNodeMaterials(renderer, env = {}) {
  const lib = renderer.library;
  if (!lib || lib.__tslHooked) return false;
  const base = lib.fromMaterial.bind(lib);
  lib.fromMaterial = (m) => {
    if (!m || m.isNodeMaterial) return base(m);
    const P = portOf(m);
    for (const p of P.lost) STATS.lost[p] = (STATS.lost[p] ?? 0) + 1;
    let n = null;
    try {
      n = nodeMaterialFor(m, env);
    } catch (e) {
      STATS.errors++;
      // (an error, not a warning: a port that fails is drawn as three's own, the voxel surface white × its vertex colour with
      // the roughness 1, as the harbour's quay looked, and that read as a look fault, not a failure: WP-GPUWORLD3)
      if (STATS.errors <= 5) console.error(`tslMaterials: ${m.name || m.type} (${P.via}) fell back to three's node material:`, e?.stack ?? e?.message ?? e);
      n = null;
    }
    // (three's own conversion: the probes on its light as on every lit WebGL program, and the clouds' shadow where patched)
    const out = n ?? litWith(base(m), { cloud: cloudShadowed(P.patches), probe: true, caustic: causticOn(m) }) ?? hiddenMaterial();
    // (the smoke's points: drawn as sprites by pointsAsSprites, not skipped)
    if (out.name === 'tsl:hidden' && P.via !== 'tsl:smoke') NOT_DRAWN.set(m, true);
    STATS.built[P.via] = (STATS.built[P.via] ?? 0) + 1;
    return out;
  };
  lib.__tslHooked = true;
  // (render/smoke.js's points drawn as sprites: WebGPU draws a point one pixel big)
  pointsAsSprites(renderer);
  // (WP-GPUWORLD: the hidden stand-ins not drawn at all: the pipeline takes its blending, depth and colour mask from
  // the classic material, so a stand-in drew its white at alpha 0 and wrote the depth; skipped before it is built)
  skipHidden(renderer);
  return true;
}

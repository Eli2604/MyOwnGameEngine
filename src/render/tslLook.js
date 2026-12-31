import * as THREE from 'three';
import {
  Fn, float, int, vec2, vec3, vec4, uniform, uniformArray, reference, materialReference, texture, texture3D, attribute, varying, property, If, Discard,
  positionLocal, positionWorld, positionView, positionViewDirection, normalLocal, normalView, normalViewGeometry, normalWorld, materialColor, vertexColor, screenCoordinate,
  mix, smoothstep, clamp, floor, fract, dot, normalize, abs, max, min, pow, sin, cos, sqrt, exp, log2, asin, select, step, dFdx, dFdy, fwidth, length, cross,
  inverseSqrt, refract, luminance, diffuseColor, negateOnBackSide, cameraViewMatrix, ivec2, mat4, referenceBuffer, textureSize, OnObjectUpdate,
} from 'three/tsl';
import RULES from '../files/rules/gpuPath.json' with { type: 'json' };
import SKIN from '../files/rules/skin.json' with { type: 'json' };
import EYES from '../files/rules/eyes.json' with { type: 'json' };
import FUR_RULES from '../files/rules/fur.json' with { type: 'json' };
const FUR_WET = FUR_RULES.wet;
import HAIR_CARDS from '../files/rules/hairCards.json' with { type: 'json' };
// (FEAT-357: the hair cards' wet lobe cap, hairCards.json shade.wetMax)
const CARD_WET_MAX = HAIR_CARDS.shade.wetMax ?? 1.6;
/** (WP-SCALPHAIR2, as hairCardMaterial.js) the TRT's tint (the hair's colour to this power) and the cap strands' fade (pixels a strand). */
const CARD_TRT_TINT = HAIR_CARDS.shade.trtTint ?? 0.5;
const CAP_FINE = HAIR_CARDS.cap.fine ?? [1.5, 4];
/** (WP-HAIRSTRANDS2, as hairCardMaterial.js CU) the cap under the close rung's strands: their own mass (hairCards.json strands.capUnder). */
const CAP_UNDER = HAIR_CARDS.strands?.capUnder ?? { tip: 0, depth: 0, spec: HAIR_CARDS.cap.spec ?? 0.3, band: [-0.0025, 0.009], noise: [0, 0], scale: [110, 360], streak: { across: 700, along: 45, soft: 0.22, px: [1.5, 3] } };
import { CLOUD_UNIFORMS } from './clouds.js';
import { causticDirect } from './tslCaustics.js';
import { MAP_CELLS } from '../sim/clouds.js';
import { SETTLE_UNIFORMS } from './settleCover.js';
import { PBR_UNIFORMS } from './pbr.js';
import { A6_UNIFORM } from '../operator/skinA6.js';
import { RELIEF_RULES } from './skinRelief.js';
import { skinDirect, skinIndirect } from './tslSkin.js';
import { DOM_U } from './hairOpacity.js';
import { CARDS } from './cardShadows.js';

/**
 * The WebGPU path's look, stage 2 (FEAT-332, AAA roadmap A15 stage 2; docs/engine/rendering/renderer-core.md "The WebGPU
 * path"; what each carries: src/files/rules/gpuPath.json `ported` and `shared`). The shared surface layers and the light
 * that the GLSL patches lay over many materials, in TSL, and the newer look's ports, each mirroring its WebGL patch and
 * reading that material's own uniforms (so the code that drives them is the same on both paths):
 *
 *   cloudSunAt(wp)                      clouds.js addCloudShadow's cloudSunAt: the share of the sun through the layer
 *   cloudDensity(xz)                    the layer's density over a point (sim/clouds.js CLOUD_GLSL), for the sky's flat layer
 *   settleCover(s, pw, nw, k, voxel)    render/settleCover.js SETTLE_GLSL: dust, sand or snow on what faces up
 *   pbrDecal(s, li, pw, nw, above, k, T)  render/pbr.js pbrDecal: grime streaks, damp, algae, soot, moss in the joints
 *   setProbeGrid(grid), probeGI()       render/probeGI.js's irradiance probes (FEAT-343): the old ambient scaled by them
 *   litWith(n, o)                       the shared light: wraps a node material's lighting model (cloud shadow on the
 *                                       directional lights, the probes on the indirect, a skin's wrap, a card's lobes)
 *   hairCardNode(m, n), coatCardNode(m, n), eyeNode(m, n)   the ports (tslMaterials.js dispatches)
 *   skinnedDirection(d)                 (WP-GPUSCARLOOK) a bind-space offset turned by the object's skinning, for a position
 *                                       three's shadow pass adds after skinning (the hair cards' width: hairCardNode)
 *   shadowOr(colour, shadow), cardIgn, shellCastOn   (WP-COATSHADOW) the card casters' shadow pass on WebGPU: a colour node
 *                                       split by the pass, the depth materials' still dither, whether the drawn object
 *                                       casts its shells' depth now (render/furShadow.js's switch); the coat cards here,
 *                                       the fur shells and feathers in tslFur.js, tslBeastShell.js, tslApeShell.js
 *   skinReliefNode(F, p, rg, k)         render/skinRelief.js reliefGLSL: the bones and veins through the skin (FEAT-379)
 */

/* ------------------------------------------------------------- small helpers ------------------------------------------------------------- */

const R = (obj, t) => reference('value', t, obj);
const LOOK = RULES.look;

/**
 * A plain [x, y, z, w] array uniform of the material (a path on it: 'userData.U.uFE.value'), as one vec4 in three's shared
 * object group (WP-GPUSWITCH3). Not materialReference(path, 'float').element(i): three makes an array reference its own
 * uniform buffer, and WebGPU allows only maxUniformBuffersPerShaderStage (12 on most adapters) in a stage: the ICT head's
 * ten such arrays made its fragment 20 and one invalid pipeline blackened the whole pass. Read each draw from the drawn
 * material (the holder may be swapped, as materialReference followed it).
 */
export function matVec4(path) {
  const keys = path.split('.');
  const v = new THREE.Vector4();
  return uniform(v).onObjectUpdate(({ material }) => {
    let a = material;
    for (const k of keys) a = a?.[k];
    if (a?.isVector4) v.copy(a);
    else if (a) v.set(a[0] ?? 0, a[1] ?? 0, a[2] ?? 0, a[3] ?? 0);
    return v;
  });
}

const SHARED_ARRAYS = new WeakMap();
/**
 * One uniformArray node for a shared table (PBR_UNIFORMS' uPbrInfo, the settled cover's patches…): each uniformArray is a
 * uniform buffer of its own on WebGPU, so a table two layers read (the PBR taps and the decals both read uPbrInfo) is one
 * node, one buffer (WP-GPUSWITCH3: the 12 a stage).
 */
export function sharedArray(arr, type) {
  let byType = SHARED_ARRAYS.get(arr);
  if (!byType) SHARED_ARRAYS.set(arr, (byType = {}));
  return (byType[type] ??= uniformArray(arr, type));
}

let LAYER_ROWS = null;
/**
 * The PBR layers' four float tables as one vec4 a layer (WP-GPUWORLD2): x uPbrTile, y uPbrHexL, z uPbrHB, w uPbrDecalL,
 * read from PBR_UNIFORMS each render (a layer's tile is set again when its scan comes in). Four tables, four uniform
 * buffers on WebGPU: the voxel surface with the scene's aerial fog came to 13 in its fragment, over the 12 a stage, and
 * was drawn plain white (the harbour's quay). One node, one buffer, for every material that reads them.
 */
export function pbrLayerRows() {
  if (LAYER_ROWS) return LAYER_ROWS;
  const PU = PBR_UNIFORMS;
  const rows = PU.uPbrTile.value.map(() => new THREE.Vector4());
  const fill = () => {
    const t = PU.uPbrTile.value, h = PU.uPbrHexL.value, b = PU.uPbrHB.value, d = PU.uPbrDecalL.value;
    for (let i = 0; i < rows.length; i++) rows[i].set(t[i] ?? 1, h[i] ?? 0, b[i] ?? 0, d[i] ?? 0);
  };
  fill();
  LAYER_ROWS = uniformArray(rows, 'vec4').onRenderUpdate(fill);
  LAYER_ROWS.fillRows = fill;
  return LAYER_ROWS;
}

/**
 * The surface's own normal in view space (the geometry's, skinned, turned to the side seen), for a port that works out the
 * material's normal (normalNode) from it (WP-GPUSKIN). Not normalView: on the WebGPU path normalView IS the material's
 * normalNode, so a normal node reading it reads itself; three writes normalView = tsl_normal at its first read, at the top
 * of the colour's function before tsl_normal is set: a zero normal for the whole light, normalize(0) = NaN in normalWorld
 * (the hemisphere, the probes, the caustics) and the figure's skin drawn black (test/webgpuSkin.test.js).
 */
export const surfaceNormalView = () => normalize(negateOnBackSide(normalViewGeometry));

/** A texture node that follows a uniform whose texture is swapped (the decals' maps, the probes' atlas). */
export function liveTexture(holder, uvNode, make = texture) {
  const t = make(holder.value, uvNode);
  t.setUpdateMatrix?.(false);
  t.onRenderUpdate(() => {
    if (holder.value && t.value !== holder.value) t.value = holder.value;
  });
  return t;
}

// pbrH22 (render/pbr.js PBR_GLSL), pbrVN
const h22 = (p) => {
  let p3 = fract(vec3(p.x, p.y, p.x).mul(vec3(0.1031, 0.103, 0.0973)));
  p3 = p3.add(dot(p3, p3.yzx.add(33.33)));
  return fract(vec2(p3.x, p3.x).add(p3.yz).mul(p3.zy));
};
const pbrVN = (p) => {
  const i = floor(p);
  const f0 = fract(p);
  const f = f0.mul(f0).mul(f0.mul(-2).add(3));
  const a = h22(i).x, b = h22(i.add(vec2(1, 0))).x, c = h22(i.add(vec2(0, 1))).x, d = h22(i.add(1)).x;
  return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
};
// GLSL's fract(sin(dot(p, k)) * 43758.5453)
const sinHash = (x) => fract(sin(x).mul(43758.5453));

/* ------------------------------------------------------------------ clouds ------------------------------------------------------------------ */

const CU = CLOUD_UNIFORMS;
/** sim/clouds.js CLOUD_GLSL cloudField: the field over xz less the level the cover sets (over 0 inside a cloud). */
export function cloudField(xz) {
  const map = CU.uCloudMap.value;
  const drift = R(CU.uCloudDrift, 'vec2');
  const merge = R(CU.uCloudMerge, 'float');
  const cover = R(CU.uCloudCover, 'float');
  const p = xz.add(drift).div(R(CU.uCloudScale, 'float').mul(MAP_CELLS));
  const m = texture(map, p);
  const n0 = mix(m.r, m.g, R(CU.uCloudSoft, 'float'));
  const n2 = texture(map, xz.add(drift).div(R(CU.uCloudScale2, 'float').mul(MAP_CELLS)).add(vec2(0.53, 0.29))).r;
  const nm = mix(n0, n2, merge).sub(0.5).mul(inverseSqrt(float(1).sub(merge).mul(float(1).sub(merge)).add(merge.mul(merge)))).add(0.5);
  const n = select(merge.greaterThan(0.001), nm, n0).add(texture(map, p.mul(0.171).add(0.37)).g.sub(0.5).mul(0.3));
  return n.sub(1).add(cover.mul(cover.mul(0.2).add(1)));
}
export function cloudDensity(xz) {
  const e = R(CU.uCloudEdge, 'float');
  return clamp(cloudField(xz).add(e).div(e.mul(2)), 0.0, 1.0);
}
/** clouds.js cloudSunAt: the share of the sun reaching a world point through the layer (uCloudLift: lightning's light). */
export function cloudSunAt(wp) {
  const cover = R(CU.uCloudCover, 'float');
  const sun = R(CU.uCloudSun, 'vec3');
  const lift = R(CU.uCloudLift, 'float');
  const k = R(CU.uCloudBase, 'float').sub(wp.y).div(max(sun.y, 0.02));
  const d = cloudDensity(wp.xz.add(sun.xz.mul(k)));
  const lit = mix(float(1).sub(d.mul(R(CU.uCloudDark, 'float').mul(0.2).add(0.75))), 1.0, lift);
  const low = mix(select(cover.greaterThanEqual(1), float(0.25), float(1)), 1.0, lift);
  return select(cover.lessThanEqual(0), float(1), select(sun.y.lessThanEqual(0.02), low, lit));
}

/* ------------------------------------------------------------- the settled cover ------------------------------------------------------------- */

const SU = SETTLE_UNIFORMS;
const setH = (p0) => {
  let p = fract(p0.mul(vec2(0.1031, 0.103)));
  p = p.add(dot(p, p.yx.add(33.33)));
  return fract(p.x.add(p.y).mul(p.x));
};
const setN = (x) => {
  const i = floor(x);
  const f0 = fract(x);
  const f = f0.mul(f0).mul(f0.mul(-2).add(3));
  return mix(mix(setH(i), setH(i.add(vec2(1, 0))), f.x), mix(setH(i.add(vec2(0, 1))), setH(i.add(vec2(1, 1))), f.x), f.y);
};
/**
 * SETTLE_GLSL settleCover on s ({ color, rough, metal }): the cover thick on what faces up, a film on steep faces, none
 * under; k the material's take; voxel: the live patches' areas take their own (the voxels skip the shared snow).
 */
export function settleCover(s, pw, nw, k, voxel = false) {
  const C = R(SU.uSetC, 'vec4');
  const K = R(SU.uSetK, 'vec4');
  let amt = C.w;
  if (voxel) {
    const RR = sharedArray(SU.uSetR.value, 'vec4');
    const YY = sharedArray(SU.uSetY.value, 'vec4');
    for (let i = 0; i < 4; i++) {
      const r = RR.element(i), y = YY.element(i);
      const inside = pw.x.greaterThan(r.x).and(pw.x.lessThan(r.z)).and(pw.z.greaterThan(r.y)).and(pw.z.lessThan(r.w)).and(pw.y.greaterThan(y.x.sub(0.05))).and(pw.y.lessThan(y.y.add(0.05)));
      amt = select(inside, y.z.mul(float(1).sub(y.w)), amt);
    }
    amt = amt.mul(step(K.x, 1.5));
  }
  amt = amt.mul(k);
  const up = smoothstep(0.35, 0.92, nw.y);
  const side = K.z.mul(float(1).sub(smoothstep(-0.05, 0.3, nw.y.negate())));
  const n1 = setN(pw.xz.mul(2.3).add(pw.y.mul(0.7)));
  const n2 = setN(pw.xz.mul(19.0).sub(pw.y.mul(3.0)));
  const g = select(K.y.greaterThan(0.5), n1.mul(0.65).add(n2.mul(0.35)), float(0.5));
  const cov = clamp(amt.mul(up.add(side)).mul(g.mul(0.7).add(0.65)), 0.0, 1.0).mul(step(0.004, amt)).toVar();
  const c = C.xyz.mul(n2.mul(0.24).add(0.88));
  return {
    ...s,
    color: mix(s.color, c, cov),
    rough: mix(s.rough, select(K.x.greaterThan(1.5), float(0.55), float(0.97)), cov),
    metal: s.metal.mul(float(1).sub(cov)),
  };
}

/* ----------------------------------------------------------------- decals ----------------------------------------------------------------- */

const PU = PBR_UNIFORMS;
const pbrRun = (h, y, len) => step(y, h).mul(float(1).sub(smoothstep(0.0, len, h.sub(y)))).mul(step(1e-6, h));
const pbrPlume = (h, y, len) => smoothstep(-0.15, 0.05, y.sub(h)).mul(float(1).sub(smoothstep(0.0, len, y.sub(h)))).mul(step(1e-6, h));
let DEC = null;
const decalTables = () =>
  (DEC ??= {
    rows: pbrLayerRows(),
    info: sharedArray(PU.uPbrInfo.value, 'vec4'),
    on: R(PU.uDecOn, 'float'),
    map: R(PU.uDecMap, 'vec4'),
    sun: R(PU.uDecSun, 'vec2'),
    moss: R(PU.uPbrMoss, 'float'),
  });
/**
 * render/pbr.js pbrDecal on s ({ color, rough, metal, h }): on what stands up, grime streaking down from the sills and
 * eaves, damp rising with algae, soot in plumes over the flues and openings, moss in the joints on the shaded side; the
 * map (render/decals.js) looked up just in front of the face. li: the layer (int node); above: m over the ground.
 */
export function pbrDecal(s, li, pw, nw, above, k0) {
  const D = decalTables();
  const k = k0.mul(D.rows.element(li).w).mul(D.on).toVar();
  const vert = float(1).sub(smoothstep(0.4, 0.75, abs(nw.y)));
  const vs = float(1).sub(smoothstep(0.8, 0.97, abs(nw.y)));
  const hn = normalize(nw.xz.add(vec2(1e-5)));
  const along = dot(pw.xz, vec2(hn.y.negate(), hn.x));
  const cav = float(1).sub(s.h);
  const NP = [pw.xz.mul(6).add(pw.y.mul(2)), pw.zx.mul(6).sub(pw.y.mul(2)), vec2(along.mul(5), pw.y.mul(0.6)), vec2(along.mul(17), pw.y.mul(1.8)), vec2(along.mul(1.7), 0.5), vec2(along.mul(4), pw.y.mul(5)), vec2(along.mul(3), pw.y.mul(1.4)), vec2(along, pw.y).mul(0.9).add(2)];
  const NV = NP.map((p) => pbrVN(p).toVar());
  const jit = vec2(NV[0], NV[1]).sub(0.5);
  const m = pw.xz.add(hn.mul(0.12)).add(jit.mul(0.16)).sub(D.map.xy).mul(D.map.zw).toVar();
  const inMap = step(0.0, m.x).mul(step(0.0, m.y)).mul(step(m.x, 1.0)).mul(step(m.y, 1.0));
  const mc = clamp(m, 0.0, 1.0);
  const e1 = liveTexture(PU.uDecE1, mc).mul(inMap).toVar();
  const e2 = liveTexture(PU.uDecE2, mc).mul(inMap).toVar();
  const shade = smoothstep(0.1, -0.6, dot(hn, D.sun));
  const sn = NV[2].mul(0.7).add(NV[3].mul(0.3));
  const grime = max(max(pbrRun(e1.x, pw.y, 1.1), pbrRun(e1.y, pw.y, 1.1)), pbrRun(e1.z, pw.y, 2.6).mul(0.75)).mul(smoothstep(0.35, 0.75, sn.add(0.12))).mul(vert);
  const tide = NV[4].mul(0.35).add(shade.mul(0.25)).add(e1.w.mul(0.7)).add(0.3);
  const damp = float(1).sub(smoothstep(tide.mul(0.55), tide, above)).mul(vert);
  const algae = damp.mul(smoothstep(0.45, 0.8, NV[5].add(shade.mul(0.3)).add(e1.w.mul(0.3)).add(cav.mul(0.3))));
  let soot = max(pbrPlume(e2.x, pw.y, 1.6), pbrPlume(e2.y, pw.y, 1.6)).mul(e2.w);
  soot = max(soot, pbrPlume(e2.z, pw.y, 1.2).mul(max(0.7, e2.w)));
  soot = max(soot, e2.w.mul(0.35)).mul(smoothstep(0.1, 0.55, NV[6].add(0.3))).mul(vs);
  const mj = vert.mul(shade).mul(smoothstep(0.5, 0.75, cav)).mul(D.info.element(li).y).mul(D.moss).mul(smoothstep(0.4, 0.7, NV[7]));
  let a = s.color, r = s.rough;
  a = mix(a, a.mul(vec3(0.42, 0.39, 0.34)), grime.mul(0.85).mul(k));
  r = mix(r, min(1.0, r.add(0.1)), grime.mul(k));
  a = mix(a, a.mul(vec3(0.6, 0.58, 0.52)), damp.mul(0.6).mul(k));
  r = mix(r, r.mul(0.75), damp.mul(0.5).mul(k));
  a = mix(a, vec3(0.04, 0.055, 0.022).mul(sn.mul(0.6).add(0.7)), algae.mul(0.7).mul(k));
  a = mix(a, vec3(0.07, 0.1, 0.03).mul(sn.mul(0.6).add(0.7)), mj.mul(0.85).mul(k));
  r = mix(r, 0.95, max(algae.mul(0.5), mj).mul(k));
  a = mix(a, vec3(0.025, 0.022, 0.02), soot.mul(0.92).mul(k));
  r = mix(r, 0.95, soot.mul(k));
  return { ...s, color: a, rough: r, metal: s.metal.mul(float(1).sub(soot.mul(k))) };
}

/* ------------------------------------------------------------- the irradiance probes ------------------------------------------------------------- */

/** The probes' grid (render/probeGI.js ProbeGrid: its atlas, box, resolution) the WebGPU path reads; null: none (the old ambient). */
const PG = {
  grid: null,
  min: uniform(new THREE.Vector3()),
  max: uniform(new THREE.Vector3(1, 1, 1)),
  res: uniform(new THREE.Vector3(5, 2, 2)),
  depth: uniform(17),
  head: uniform(new THREE.Vector4()), // on, weighted, strength, specOcc
  look: uniform(new THREE.Vector4(0.12, 3, 0.5, 0)), // factor min, max, normal offset
  open: [0, 1, 2].map(() => uniform(new THREE.Vector4(1, 0, 0, 0))), // the open sky's R, G, B harmonics
  atlas: { value: null },
};
export const probeGrid = () => PG.grid;
/** The grid the WebGPU path reads (render/view.js: the ProbeGI's grid, not put in the scene there: three's node lights would take it for a light). */
export function setProbeGrid(grid) {
  PG.grid = grid ?? null;
  PG.atlas.value = grid?.texture ?? null;
}
const fromHalf = THREE.DataUtils.fromHalfFloat;
/** The header row of the atlas (probeGI.js writeHeader), read on the CPU: the switches and the open sky (D: the atlas's depth, five pages). */
export function probeHeader(data, res, D = 5 * (res[2] + 2) + 1) {
  const at = (x) => {
    const t = (x + res[0] * res[1] * (D - 1)) * 4;
    return [0, 1, 2, 3].map((c) => fromHalf(data[t + c]));
  };
  return { open: [at(0), at(1), at(2)], head: at(3), look: at(4), depth: D };
}
function probeUpdate() {
  const g = PG.grid;
  const t = g?.texture;
  if (!t?.image?.data) return;
  PG.atlas.value = t;
  const res = [g.resolution.x, g.resolution.y, g.resolution.z];
  const H = probeHeader(t.image.data, res, t.image.depth);
  PG.min.value.copy(g.boundingBox.min);
  PG.max.value.copy(g.boundingBox.max);
  PG.res.value.set(res[0], res[1], res[2]);
  PG.depth.value = t.image.depth ?? H.depth;
  PG.head.value.set(...H.head);
  PG.look.value.set(...H.look);
  H.open.forEach((o, i) => PG.open[i].value.set(...o));
}
const probeE = (c, n) => c.x.mul(0.886227).add(c.y.mul(n.y).add(c.z.mul(n.z)).add(c.w.mul(n.x)).mul(1.023328));
/**
 * The probes' factor at the fragment (probeGI.js PROBE_GI_PARS, its trilinear lookup: the medium and low tiers'; the
 * weighted eight-probe lookup of high and ultra not ported): rgb what the old ambient is scaled by, a the sky's reflection.
 */
let HOOKED = false;
export function probeGI() {
  // (the grid's box, resolution and header read once a frame, while a material reads them)
  if (!HOOKED) {
    HOOKED = true;
    PG.head.onFrameUpdate(() => (probeUpdate(), PG.head.value));
  }
  const wn = normalize(normalWorld);
  const wp = positionWorld;
  const res = PG.res, bmin = PG.min, bmax = PG.max;
  const sp = bmax.sub(bmin).div(max(res, vec3(1)));
  const q = wp.add(wn.mul(sp).mul(PG.look.z));
  const past = max(bmin.sub(q), q.sub(bmax)).div(sp);
  const inside = float(1).sub(clamp(max(max(past.x, past.y), past.z), 0.0, 1.0)).toVar();
  const uvw = clamp(q.sub(bmin).div(bmax.sub(bmin)), vec3(0.5).div(res), vec3(1).sub(vec3(0.5).div(res)));
  const zb = uvw.z.mul(res.z).add(1);
  const page = res.z.add(2);
  const tap = (z) => liveTexture(PG.atlas, vec3(uvw.xy, z.div(PG.depth)), texture3D);
  const r = tap(zb), g = tap(zb.add(page)), b = tap(zb.add(page.mul(2)));
  const e = max(vec3(probeE(r, wn), probeE(g, wn), probeE(b, wn)), vec3(0));
  const e0 = max(vec3(probeE(PG.open[0], wn), probeE(PG.open[1], wn), probeE(PG.open[2], wn)), vec3(1e-3));
  const fac0 = clamp(e.div(e0), vec3(PG.look.x), vec3(PG.look.y));
  const on = step(0.5, PG.head.x).mul(inside);
  const so = mix(1.0, clamp(luminance(fac0), 0.0, 1.0), clamp(PG.head.w, 0.0, 1.0).mul(on));
  const fac = mix(vec3(1), fac0, PG.head.z.mul(on));
  return vec4(fac, so);
}

/* --------------------------------------------------------------- the shared light --------------------------------------------------------------- */

/**
 * The material's light with what the GLSL patches add to three's lights chunks (each optional): o.cloud the clouds'
 * shadow on the directional lights and the sky's light dimmer under them (addCloudShadow), o.probe the irradiance probes
 * on the indirect light, o.skin the figure's skin's light (render/tslSkin.js skinDirect: the wrap or the pre-integrated table, the
 * light through the thin parts, two lobes; skinIndirect: the occlusion warmer; { mask, n0, curv, ao, wrap }), o.direct(data, builder,
 * base) a card's own direct light in place of three's for the directional lights, o.caustic the caustics under and over the
 * water on the directional lights (render/tslCaustics.js, FEAT-370). Returns n.
 */
export function litWith(n, o = {}) {
  if (!n?.isNodeMaterial || !n.lights || !(o.cloud || o.probe || o.skin || o.direct || o.caustic)) return n;
  const base = n.setupLightingModel.bind(n);
  n.setupLightingModel = (builder) => {
    const lm = base(builder);
    if (!lm) return lm;
    const direct = lm.direct.bind(lm);
    const indirect = lm.indirect.bind(lm);
    let cut = null;
    const cutNode = () => (cut ??= cloudSunAt(positionWorld).toVar('tsl_cloudCut'));
    lm.direct = (data, b) => {
      const dir = !!data.lightNode?.light?.isDirectionalLight;
      let d = data;
      if (o.cloud && dir) d = { ...d, lightColor: d.lightColor.mul(cutNode()) };
      if (o.direct && dir) return o.direct(d, b, direct);
      // (the skin's light over three's: the wrap or the pre-integrated table, the light through, two lobes; WP-WGPU3C)
      if (o.skin) skinDirect(lm, d, o.skin);
      // (the caustics: the net under the water, the sun mirrored off it onto what is over it: render/tslCaustics.js, FEAT-370)
      if (o.caustic && dir) return causticDirect(d, b, direct);
      return direct(d, b);
    };
    lm.indirect = (b) => {
      const C = b.context;
      if (o.probe && PG.grid) {
        const f = probeGI().toVar('tsl_probeGI');
        C.irradiance?.mulAssign(f.xyz);
        C.iblIrradiance?.mulAssign(f.xyz);
        C.radiance?.mulAssign(f.w);
      }
      if (o.cloud) C.irradiance?.mulAssign(mix(1.0, 0.65, float(1).sub(cutNode())));
      if (o.skin?.ao) skinIndirect(C, o.skin);
      return indirect(b);
    };
    return lm;
  };
  return n;
}
/** The probes on every lit material three converts (as the WebGL path's chunk reaches every lit program), once a grid is set. */
export const withProbes = (n) => (PG.grid ? litWith(n, { probe: true, caustic: !n.transparent && !n.userData?.noCaustics }) : n);
/** The probes' uniforms from the grid now (once a frame by the node update; the tests call it). */
export const lookFrame = () => probeUpdate();

/* ------------------------------------------------------------------ the hair cards ------------------------------------------------------------------ */

const hcHash = (p) => sinHash(dot(p, vec2(127.1, 311.7)));
const hcIgn = (p) => fract(fract(dot(p, vec2(0.06711056, 0.00583715))).mul(52.9829189));

/* ------------------------------------------------------- the card casters' shadow pass (WP-COATSHADOW) ------------------------------------------------------- */

/**
 * (WP-COATSHADOW) The still dither the cards' depth materials discard by (render/cardShadows.js and furShadow.js: cardIgn,
 * furIgn on gl_FragCoord), on the shadow map's texels.
 */
export const cardIgn = hcIgn;
/**
 * (WP-COATSHADOW) A caster's colour node in two: shadow in three's WebGPU shadow pass (its own shared material,
 * isShadowPassMaterial, which takes the alpha of this node: the depth material's cut-outs and dither, never the colour
 * pass's uniforms, which a materialReference would look for on that material), colour in every other pass.
 */
export const shadowOr = (colour, shadow) => Fn((builder) => (builder.material?.isShadowPassMaterial ? shadow : colour))();
/**
 * (WP-COATSHADOW) 1 where the drawn object casts its WebGL shell depth now (render/furShadow.js setFurShadow puts the shells'
 * depth on it as its customDepthMaterial on the tiers whose cards cast, shadows.json tiers' cards), else 0: the fur shells'
 * shadow pass on WebGPU out and dithered only there, below them the hide's own shape as on WebGL. Read each draw, from the
 * object (the shadow pass's material is not the caster's).
 */
export const shellCastOn = uniform(0).onObjectUpdate(({ object }) => (object?.customDepthMaterial ? 1 : 0));
const FUR_SHADOW = FUR_RULES.shadow;
/** (WP-FURCLOSE2) the coat cards' and fins' strands: rules fur.json fringe. */
const FRINGE = FUR_RULES.fringe;
/**
 * (WP-COATSHADOW) render/furShadow.js furShellDepth's opacity, for the shadow pass's colour node: the skin whole; a shell past
 * it (shell 0 .. 1 how far out) dithered at fur.json shadow.opacity × (1 − shell)^shadow.fade; where the object does not
 * cast its shells' depth now (shellCastOn 0) all of it whole, as three's own depth on WebGL. cover (WP-PILELOOK, optional:
 * furShellDepth's cover): 0..1 times the opacity (a garment's pile: its strands' share).
 */
export const shellShadow = (shell, cover = null) =>
  Fn(() => {
    const a0 = float(FUR_SHADOW.opacity).mul(pow(max(float(1).sub(shell), 1e-6), FUR_SHADOW.fade));
    const a = cover ? a0.mul(cover) : a0;
    If(shellCastOn.greaterThan(0.5).and(shell.greaterThan(0.001)).and(a.lessThanEqual(cardIgn(screenCoordinate.xy))), () => Discard());
    return vec4(0, 0, 0, 1);
  })();
/**
 * (WP-COATSHADOW) The shells' place for three's shadow pass (castShadowPositionNode): disp, the offset the port's
 * setupPosition adds before skinning (bind space), skinned as an offset (skinnedDirection), and after (an offset after
 * skinning, the wind's bend) added; both only where the object casts its shells' depth now (shellCastOn), else the skin's
 * place, as three's own depth on WebGL. On a mesh not skinned (a dog's or an animal's part-by-part shells: an InstancedMesh
 * on its bone, its instances the identity) the offset is added as it is, in the mesh's own space.
 */
export const shellCastPosition = (disp, after = null) => {
  const p = positionLocal.add(skinnedDirection(disp.mul(shellCastOn)));
  return after ? p.add(after.mul(shellCastOn)) : p;
};
const p22 = (c) => pow(max(c, vec3(0)), vec3(2.2));

/**
 * (WP-GPUSCARLOOK) A bind-space offset d turned as three's skinning turns the object's points (three/src/nodes/accessors/
 * Skinning.js: the bone matrices by skinIndex and skinWeight, between bindMatrix and its inverse; their 3×3 on d, not
 * normalised, so its length is kept). Skinning is linear, so skinned(p) + this is skinned(p + d): for an offset three's
 * shadow pass can only add after skinning (it draws with one shared material that runs just this material's positionNode,
 * not its setupPosition). d itself on a mesh that is not skinned. The bone matrices as three reads them: a uniform buffer,
 * or the skeleton's bone texture past the uniform buffer's size.
 */
export function skinnedDirection(d) {
  return Fn((builder) => {
    const sk = builder.object?.isSkinnedMesh ? builder.object.skeleton : null;
    if (!sk) return d;
    const nb = sk.bones.length;
    let bones;
    if (nb * 64 <= builder.getUniformBufferLimit()) bones = referenceBuffer('skeleton.boneMatrices', 'mat4', nb);
    else {
      if (sk.boneTexture === null) sk.computeBoneTexture();
      const T = texture(sk.boneTexture);
      OnObjectUpdate(({ object }) => {
        if (object.skeleton.boneTexture === null) object.skeleton.computeBoneTexture();
        T.value = object.skeleton.boneTexture;
      });
      bones = {
        element: (i) => {
          const size = int(textureSize(T).x).toConst();
          const j = int(i).mul(4).toConst();
          const y = j.div(size).toConst();
          const x = j.sub(y.mul(size)).toConst();
          return mat4(T.load(ivec2(x, y)), T.load(ivec2(x.add(1), y)), T.load(ivec2(x.add(2), y)), T.load(ivec2(x.add(3), y)));
        },
      };
    }
    const si = attribute('skinIndex', 'uvec4'), sw = attribute('skinWeight', 'vec4');
    const M = bones.element(si.x).mul(sw.x).add(bones.element(si.y).mul(sw.y)).add(bones.element(si.z).mul(sw.z)).add(bones.element(si.w).mul(sw.w));
    const S = reference('bindMatrixInverse', 'mat4').mul(M).mul(reference('bindMatrix', 'mat4'));
    return S.mul(vec4(d, 0)).xyz;
  })();
}

/**
 * operator/hairCardMaterial.js on n (three's node version of the card's material): the strand atlas's slot (or the cap's
 * combed strands), the tips' fade, the edge by a still dither against the alpha (no MSAA read on this path: the WebGL
 * path's fallback), the wet, snow and rime (furShade.js FUR_FRAG_COLOUR), the card's width and the wind's bend; the two
 * lobes (R and TRT along the strand), the self-shadow, the scatter from behind and the inner layers' darker indirect.
 * The trace map's stains are left out (gpuPath.json notPorted). WP-HAIR2 as the WebGL path: each card's and strand's own
 * value, the roots darker, the highlights shifted by the strand's and card's id, the flyaways (aLay.z 2), the cap's
 * hairline broken into hairs, the solid level (low) cut hard; the dither still (no TAA on this path), the normal as
 * three's node path gives it. WP-GPUNECKHAIR: the deep opacity map (render/hairOpacity.js, high and ultra; its passes here
 * render/tslHairDom.js): the sun's light through exp(-k × the hair's opacity in front), as hairCardMaterial.js's hcDomOpacity;
 * where it is in the map worked out in the vertex stage and carried with the card's id (one vertex output, as before).
 * WP-AGESKIN2 (the fringe's sparkly edge, hairCards.json alpha.edge, as hairCardMaterial.js): the lobes widened by how much the
 * strand's tangent (here from the screen's derivatives, noisy at a card's edge) turns across a pixel, the highlights by the
 * fragment's own coverage, each strand's shift faded where the strands are finer than a pixel, the coverage sharpened before the
 * still dither (no TAA on this path). WP-AGESKIN3 (alpha.edge.crisp): the coverage sharpened to its own pixel before that dither;
 * WP-HAIRSOFT (crisp.soft): a card's ramp at least soft wide, so its see-through inside is not cut whole or empty.
 * WP-HAIRCOLD (FEAT-421, as hairCardMaterial.js): body hair's single strands as wet as their own part of him (uBhWet by the group in
 * aLay.y), carried to the fragment in vCard's third component (no new vertex output), and lifted about the root by the chill less
 * that wet (uBhUp) before skinning, in setupPosition.
 * WP-HAIRSTRANDS (as hairCardMaterial.js): the close rung's strands from the guides (aLay.z 3: operator/scalpStrands.js) opaque
 * across their ribbon, the tip thinned by a hash cut along the strand (uHcStrand.x from where, .y cuts), root to tip, the roots
 * darker; their edges the geometry's under the canvas's (or the SSS pass's) MSAA samples; the cap under them darkened by
 * uHcStrand.w × its cover and its share of the highlights with it. Selects, no branch; no new vertex output.
 * WP-HAIRSTRANDS2 (as hairCardMaterial.js): under the strands (uHcStrand.z 1) the cap their own mass: towards the tip's colour
 * (strands.capUnder.tip), shaded as a strand capUnder.depth out, capUnder.spec of the highlights along its comb (its tangent
 * here from the screen's derivatives of the comb's stripes, square to them: the card's v is 0 all over the cap), its edge at
 * capUnder.mid ± a two-octave value noise on its own place (cN) over ± capUnder.soft. Still no new vertex output.
 * WP-HAIRLINE (as hairCardMaterial.js): that edge by the metres inside the hairline (the cap's aCard.x, in vCard.y), two finer
 * noises on it over capUnder.band, broken into streaks along the comb (capUnder.streak); no new vertex output.
 */
export function hairCardNode(m, n) {
  const H = m.userData.hair;
  const U = (k, t) => materialReference(`userData.hair.${k}.value`, t);
  const atlasI = U('uHcAtlas', 'vec4'), alphaI = U('uHcAlpha', 'vec4'), shade = U('uHcShade', 'vec4'), spec = U('uHcSpec', 'vec4'), self = U('uHcSelf', 'vec4');
  const vary = U('uHcVary', 'vec4'), solid = U('uHcSolid', 'vec4'), edge = U('uHcEdge', 'vec4'), fade = U('uHcFade', 'vec4');
  // (WP-HAIRSTRANDS: the strands' tip cut, the cap's darkening under them)
  const strandI = U('uHcStrand', 'vec4');
  // (WP-HAIRSCATTER: the TT lobe and the dual scattering, hairCards.json scatter; ms2.w the tier's weight, read each frame)
  const ttI = U('uHcTT', 'vec4'), msI = U('uHcMs', 'vec4'), ms2 = U('uHcMs2', 'vec4');
  // (WP-GPUNECKHAIR: where the card is in the deep opacity map (its matrix × the world place, as drawn: the bend after skinning),
  // with the card's id in w: one varying)
  const vDom = varying(vec4(R(DOM_U.uHcDomMat, 'mat4').mul(vec4(positionWorld, 1)).xyz, attribute('aCard', 'vec4').z));
  const vId = vDom.w;
  const dom = R(DOM_U.uHcDom, 'vec4'), domB = R(DOM_U.uHcDomB, 'vec4');
  const domO = property('float', 'tsl_hcDomO'), domW = property('float', 'tsl_hcDomW'), strandSh = property('float', 'tsl_hcStrandSh');
  const sid = property('float', 'tsl_hcSid');
  // (WP-GPUSCARLOOK: the vertex stage's uniforms bound to this material, n, whose userData is the card's: three's WebGPU shadow
  // pass draws the positionNode or castShadowPositionNode with a material of its own, where a materialReference finds no
  // userData.hair)
  const UN = (k, t) => reference(`userData.hair.${k}.value`, t, n);
  const wx = UN('uFurWx', 'vec2'), rime = U('uFurRime', 'float'), flow = UN('uFlow', 'vec3'), time = UN('uTime', 'float'), cardW = UN('uCardW', 'float');
  const aCard = attribute('aCard', 'vec4'), aSide = attribute('aSide', 'vec3');
  const aLay = attribute('aLay', 'vec4');
  const vLay = varying(aLay), vRoot = varying(attribute('aRoot', 'vec3')), vTip = varying(attribute('aTip', 'vec3'));
  const wetV = clamp(wx.x, 0.0, 1.0);
  // (WP-HAIRCOLD: body hair, a single strand (aLay.z 2): its own part's wet (uBhWet by its group, aLay.y's whole part), carried in
  // vCard.z; lifted about its root by the chill less that wet (uBhUp), as long as it is (aLay.y's fraction × 0.1 m))
  const single = step(1.5, aLay.z);
  const bw = dot(UN('uBhWet', 'vec4'), vec4(1).sub(min(abs(vec4(floor(aLay.y)).sub(vec4(0, 1, 2, 3))), vec4(1)))).mul(single);
  const bhUp = UN('uBhUp', 'vec2');
  const upA = bhUp.y.mul(max(float(0), bhUp.x.sub(bw))).mul(single);
  const wetVx = max(wetV, bw);
  const vCard = varying(vec3(aCard.y, aCard.x, bw));
  const wetF = max(wetV, vCard.z);
  const vCapP = varying(positionLocal), vCapS = varying(aSide.mul(1000));
  // (the cap's stripes across its comb; WP-HAIRSTRANDS2: its tangent along the comb from them, below)
  const capS = vCapS.div(max(length(vCapS), 1e-6));
  const capX = dot(vCapP, capS).mul(HAIR_CARDS.cap.stripes ?? 900);
  const capOn = vLay.z.greaterThan(0.5).and(vLay.z.lessThan(1.5));
  // (the card's width across its lock, before skinning: the bind space's, as begin_vertex has it; and the cold's lift)
  const baseSetup = n.setupPosition.bind(n);
  n.setupPosition = (builder) => {
    const nb = attribute('normal', 'vec3');
    const lift = nb.mul(sin(upA)).sub(normalize(cross(nb, aSide).add(vec3(1e-6))).mul(float(1).sub(cos(upA)))).mul(aCard.x.mul(fract(aLay.y)).mul(0.1));
    positionLocal.addAssign(aSide.mul(aCard.y.sub(0.5)).mul(cardW).mul(float(1).sub(wetVx.mul(0.4))).add(lift));
    return baseSetup(builder);
  };
  // the wind's bend by the square of how far along, a flutter per card (after skinning, as project_vertex has it)
  const bend = aCard.x.mul(aCard.x).mul(min(1.0, aCard.w.mul(4)));
  n.positionNode = positionLocal
    .add(flow.mul(bend).mul(1.2).mul(float(1).sub(wetVx.mul(0.5))))
    .add(normalLocal.mul(sin(time.mul(7).add(aCard.z.mul(61)).add(aCard.x.mul(5)))).mul(length(flow)).mul(bend).mul(0.012));
  // (WP-GPUSCARLOOK) its shadow as the WebGL path's hairCardDepth (render/cardShadows.js): three's WebGPU path has no
  // customDepthMaterial; its shadow pass draws every caster with one shared material that takes only this material's
  // positionNode (or castShadowPositionNode) and colorNode. The width above is set in setupPosition, before skinning, so that
  // pass drew each card as the line it is built as (its two edges one point): no shadow from the hair at all, the temple and
  // the scalp under it in the key light's full glare (the old scar there a white streak, the scalp a white patch through
  // the hair). Here the width (hairCardDepth's: no wet narrowing) skinned as an offset, then the wind's bend, after skinning
  const sideW = aSide.mul(aCard.y.sub(0.5)).mul(UN('uCardW', 'float'));
  n.castShadowPositionNode = positionLocal.add(skinnedDirection(sideW)).add(UN('uFlow', 'vec3').mul(bend).mul(1.2));
  const thick = property('float', 'tsl_hcThick');
  const depthP = property('float', 'tsl_hcDepth');
  // (WP-HAIRSPECKS: the layer it is shaded at: the card's, the cap's towards the outer one across its hairline band)
  const layP = property('float', 'tsl_hcLay');
  const gloss = property('float', 'tsl_hcGloss');
  const specK = property('float', 'tsl_hcSpecK');
  const out = vCard.y;
  n.alphaToCoverage = false;
  n.transparent = false;
  // (WP-GPUSCARLOOK) in the shadow pass the opacity as hairCardDepth's (its uDomMode 0): the cap and a flyaway whole, a card at
  // cards.hairOpacity, thinner across its lock, fading over cards.tipFade, dithered by a still noise on the map's texels; not
  // the colour pass's atlas and light (three's shadow pass builds this material's colorNode: by the pass's material, below)
  const vS = varying(vec3(aCard.x, aCard.y, attribute('aLay', 'vec4').z));
  const shadowOpacity = Fn(() => {
    const a = float(CARDS.hairOpacity).mul(float(1).sub(smoothstep(1 - CARDS.tipFade, 1.0, vS.x))).mul(sqrt(max(0.0, float(1).sub(abs(vS.y.mul(2).sub(1))))));
    If(vS.z.lessThan(0.5).and(a.lessThanEqual(hcIgn(screenCoordinate.xy))), () => Discard());
    return vec4(0, 0, 0, 1);
  })();
  const colour = Fn(() => {
    // the cap: strands combed along it about half a millimetre apart (WP-SCALPHAIR: hairCards.json cap.stripes, was 900), opaque
    // inside the hairline
    const hcX = capX, hcK = floor(hcX);
    // (WP-SCALPHAIR2: the strands' own cut, value and shift by the pixels a strand covers, cap.fine, as hairCardMaterial.js)
    const fine = smoothstep(CAP_FINE[0], CAP_FINE[1], float(1).div(max(fwidth(hcX), 1e-4))), hR = hcHash(vec2(hcK, 3.1));
    const th = hR.sub(0.5).mul(2).mul(solid.w).mul(fine).add(0.5);
    // (WP-HAIRSTRANDS2: under the strands, strandI.z 1, its edge uneven (cN, two octaves on its own place) and soft; its colour
    // towards the tip's, the strands' own mass)
    const CU = CAP_UNDER, on = strandI.z;
    // (WP-HAIRLINE, as hairCardMaterial.js: by the metres inside the hairline (the cap's aCard.x, vCard.y), two finer noises on it,
    // over capUnder.band, broken into streaks along the comb (capUnder.streak), the plain ramp where a streak is under px pixels:
    // through the sharpening and the still dither below it thins out in hair-like streaks, not along a line)
    const ST = CU.streak ?? { across: 700, along: 45, soft: 0.22, px: [1.5, 3] };
    const dn = vCard.y.add(cN(vCapP.mul(CU.scale[0])).sub(0.5).mul(2 * CU.noise[0])).add(cN(vCapP.mul(CU.scale[1])).sub(0.5).mul(2 * CU.noise[1]));
    const ra = smoothstep(CU.band[0], CU.band[1], dn);
    const xs = dot(vCapP, capS);
    const st = cN(vCapP.mul(ST.along).add(capS.mul(xs.mul(ST.across - ST.along))));
    const sf = smoothstep(ST.px[0], ST.px[1], float(1).div(max(fwidth(xs.mul(ST.across)), 1e-4)));
    const te = mix(float(ST.soft), float(1 - ST.soft), st);
    const capA = mix(smoothstep(th.sub(0.12), th.add(0.12), clamp(vLay.w, 0.0, 1.0)), mix(ra, smoothstep(te.sub(ST.soft), te.add(ST.soft), ra), sf), on);
    // (WP-HAIRSPECKS, as hairCardMaterial.js hcOpen: under the strands its darkening (the roots', the cover's, the self-shadow's and the
    // inner layer's) fading with its coverage across the band: the hair's own colour over the skin where the strands thin out)
    const open = float(1).sub(ra).mul(on).mul(select(capOn, float(1), float(0)));
    const capC = p22(mix(vRoot, vTip, on.mul(CU.tip))).mul(hR.sub(0.5).mul(0.3).mul(fine).add(0.87)).mul(float(1).sub(vary.w.mul(float(1).sub(open))));
    // the card: its slot of the strand atlas (alpha, depth, root to tip, id)
    const hcU = clamp(vCard.x, 0.03, 0.97);
    const uvA = vec2(vLay.y.add(hcU).div(atlasI.x), clamp(vCard.y, 0.0, 1.0));
    const T = texture(H.uHairAtlas.value, uvA);
    const dd = fwidth(uvA.mul(atlasI.yz));
    const mip = max(0.0, log2(max(max(dd.x, dd.y), 1e-4)));
    const cardA = clamp(T.x.mul(atlasI.w.mul(mip).add(1)), 0.0, 1.0).mul(float(1).sub(smoothstep(alphaI.y, 1.0, vCard.y)));
    const cardC = mix(p22(vRoot), p22(vTip), smoothstep(0.0, 1.0, vCard.y.mul(0.75).add(T.z.mul(0.25))))
      .mul(T.w.sub(0.5).mul(vary.y).add(1))
      .mul(float(1).sub(vary.w.mul(float(1).sub(smoothstep(0.0, 0.3, vCard.y)))));
    // a flyaway: one strand down the middle of its thin card
    const flyA = float(1).sub(smoothstep(0.12, 0.5, abs(vCard.x.sub(0.5)))).mul(float(1).sub(smoothstep(0.6, 1.0, vCard.y)));
    const flyC = mix(p22(vRoot), p22(vTip), vCard.y.mul(0.5).add(0.5));
    const cap = capOn, fly = vLay.z.greaterThan(1.5);
    // (WP-HAIRSTRANDS) a strand from a guide (aLay.z 3): opaque across, its tip thinned by a hash cut along its own length
    const str = vLay.z.greaterThan(2.5);
    const strA = step(hcHash(vec2(vId.mul(97.3), floor(vCard.y.mul(strandI.y)))), float(1).sub(smoothstep(strandI.x, 1.0, vCard.y)));
    // (WP-HAIRSPECKS: a vellus hair's root (aLay.w under 1) not darker: scalpStrands.js)
    const strC = mix(p22(vRoot), p22(vTip), smoothstep(0.0, 1.0, vCard.y)).mul(float(1).sub(vary.w.mul(step(0.999, vLay.w)).mul(float(1).sub(smoothstep(0.0, 0.3, vCard.y)))));
    // (the cap under the strands darker by the hair's cover, its opacity: uHcStrand.w, 0 where no strands are drawn)
    const capK = float(1).sub(strandI.w.mul(clamp(vLay.w, 0.0, 1.0)).mul(float(1).sub(open)));
    let a = select(cap, capA, select(fly, select(str, strA, flyA), cardA));
    let c = select(cap, capC.mul(capK), select(fly, select(str, strC, flyC), cardC)).mul(vId.sub(0.5).mul(2).mul(vary.x).add(1));
    depthP.assign(select(cap, on.mul(mix(float(1), float(CU.depth), ra)), select(fly, float(1), T.y)));
    layP.assign(mix(clamp(vLay.x, 0.0, 1.0), float(1), open));
    // (WP-AGESKIN2: the strand's own shift faded to the lock's mean where the strands are finer than a pixel)
    // (WP-SCALPHAIR: the cap's strands each their own shift, the stripe's hash)
    sid.assign(select(cap, mix(float(0.5), hR, fine), select(fly, vId, mix(T.w, 0.5, smoothstep(fade.x, fade.y, max(dd.x, dd.y))))));
    // (a single strand's share of the two highlights, aLay.w: a flyaway's 1, a brow hair's brows.spec; WP-BROWFIX2; WP-AGESKIN2:
    // by the fragment's own coverage, a strand's faint edge not lit as a whole strand)
    // (WP-SCALPHAIR: the cap, the roots under the cards, its share cap.spec, alphaI.w: whole, a broad sheen read as a pale bare scalp)
    // (WP-HAIRSTRANDS2: under the strands its share capUnder.spec, not cap.spec: the light along their mass)
    specK.assign(select(cap, alphaI.w, select(fly, clamp(vLay.w, 0.0, 1.0), float(1))).mul(smoothstep(edge.y, edge.z, a)).mul(select(cap, float(1).sub(strandI.w).mul(mix(float(1), float(CU.spec).div(max(alphaI.w, 1e-3)), on)), float(1))));
    // the edge: the solid level cut hard (opaque clumps), else a still dither against the alpha (WP-AGESKIN2: sharpened first)
    const sa = smoothstep(solid.y, solid.z, a);
    a = select(solid.x.greaterThan(0.5), select(sa.lessThan(0.5), float(0), float(1)), a);
    // (WP-AGESKIN3: the coverage sharpened to its own pixel first, as hairCardMaterial.js (alpha.edge.crisp, uHcEdge.w): 0 or 1
    // inside and between the strands, a pixel's ramp across each strand's edge, so the still dither below is on the edges only,
    // not a speckle over the fringe's faint strands and the hairline)
    // (WP-HAIRSOFT: a card's ramp at least crisp.soft wide, alphaI.z: its soft see-through inside kept; the cap and flyaways as before)
    a = clamp(a.sub(edge.w).div(max(max(fwidth(a).mul(HAIR_CARDS.alpha.edge.crisp.px), 1e-4), select(cap.or(fly), float(0), alphaI.z))).add(0.5), 0.0, 1.0);
    If(a.lessThan(alphaI.x).or(smoothstep(fade.z, fade.w, a).lessThan(hcIgn(screenCoordinate.xy))), () => Discard());
    // wet darker and glossier, snow on the strands facing up, rime on the tips
    const wet = wetF, snow = clamp(wx.y, 0.0, 1.0);
    c = c.mul(float(1).sub(wet.mul(0.45)));
    const up = normalize(normalWorld).y;
    const sn = snow.mul(smoothstep(0.15, 0.6, up)).mul(smoothstep(0.2, 0.9, out.add(0.25)));
    c = mix(c, vec3(0.9, 0.92, 0.95), sn);
    const rm = clamp(rime, 0.0, 1.0).mul(smoothstep(0.35, 1.0, out));
    c = mix(c, vec3(0.84, 0.88, 0.93), rm.mul(0.85));
    // (the wet gloss capped as the WebGL path's: furShade.js wetGloss, rules fur.json wet; WP-FUR)
    gloss.assign(min(wet.mul(FUR_WET.gain).add(1), float(FUR_WET.max)).mul(float(1).sub(sn.mul(0.8))).mul(float(1).sub(rm.mul(0.6))));
    strandSh.assign(float(1).sub(depthP).mul(self.y));
    thick.assign(float(1).sub(layP).mul(self.x).add(strandSh));
    // (the deep opacity map, hairCardMaterial.js hcDomOpacity: the opacity in front of the point, piecewise linear between the
    // slices' ends; WebGPU's rows from the top: v flipped. Where it holds, fading at its border; not the brows)
    const cD = vDom.xyz;
    const DT = liveTexture(DOM_U.uHcDomMap, clamp(vec2(cD.x, float(1).sub(cD.y)), 0.0, 1.0), (v, uv) => texture(v, uv, float(0)));
    const t = cD.z.sub(DT.w).sub(dom.y);
    const O = DT.x.mul(clamp(t.div(domB.x), 0.0, 1.0))
      .add(DT.y.sub(DT.x).mul(clamp(t.sub(domB.x).div(domB.y.sub(domB.x)), 0.0, 1.0)))
      .add(DT.z.sub(DT.y).mul(clamp(t.sub(domB.y).div(domB.z.sub(domB.y)), 0.0, 1.0)));
    const e = smoothstep(vec2(0), vec2(dom.w), cD.xy).mul(smoothstep(vec2(0), vec2(dom.w), vec2(1).sub(cD.xy)));
    domO.assign(max(O, 0.0));
    domW.assign(e.x.mul(e.y).mul(step(0.0, cD.z)).mul(step(cD.z, 1.0)).mul(float(1).sub(step(1.5, vLay.z).mul(step(vLay.w, 0.999)))).mul(step(0.5, dom.x)));
    return vec4(c, 1);
  })();
  // (the shadow pass's own material is three's isShadowPassMaterial: there the opacity alone, else the colour)
  n.colorNode = Fn((builder) => (builder.material?.isShadowPassMaterial ? shadowOpacity : colour))();
  n.aoNode = mix(self.w, 1.0, clamp(layP.add(depthP.mul(0.35)), 0.0, 1.0));
  // the strand's tangent in view space: the way the card's v (root to tip) runs on the screen (skinned as drawn)
  // (WP-HAIRSTRANDS2: the cap's along its comb, square to its stripes' gradient on the surface: its v is 0 all over)
  const tangent = () => {
    const P = positionView, N = normalize(normalView);
    const dp1 = dFdx(P), dp2 = dFdy(P), dv1 = dFdx(vCard.y), dv2 = dFdy(vCard.y);
    const tv = normalize(cross(dp2, N).mul(dv1).add(cross(N, dp1).mul(dv2)).add(vec3(1e-7)));
    const gx = cross(dp2, N).mul(dFdx(capX)).add(cross(N, dp1).mul(dFdy(capX)));
    return select(capOn, normalize(cross(N, gx).add(vec3(1e-7))), tv);
  };
  return litWith(n, {
    cloud: false,
    probe: !!PG.grid,
    direct: ({ lightDirection: L, lightColor: Lc, reflectedLight }) => {
      const V = positionViewDirection, Tn = tangent(), Nn = normalize(normalView);
      const sinL = clamp(dot(Tn, L), -1, 1), sinV = clamp(dot(Tn, V), -1, 1);
      const thH = asin(sinL).add(asin(sinV)).mul(0.5);
      const Lp = L.sub(Tn.mul(sinL)), Vp = V.sub(Tn.mul(sinV));
      const cosPhi = dot(Lp, Vp).mul(inverseSqrt(max(dot(Lp, Lp).mul(dot(Vp, Vp)), 1e-6)));
      const wet = wetF;
      // (WP-AGESKIN2: specular anti-aliasing, the lobes wider by how much the strand turns across a pixel)
      const aa = length(fwidth(Tn)).mul(edge.x);
      const bR0 = shade.z.div(wet.add(1)), bT0 = shade.w.div(wet.mul(0.5).add(1)), aa2 = aa.mul(aa);
      const bR = sqrt(bR0.mul(bR0).add(aa2)), bT = sqrt(bT0.mul(bT0).add(aa2));
      const jit = sid.sub(0.5).mul(2).add(vId.sub(0.5)).mul(vary.z);
      const dR = thH.sub(shade.x).sub(jit).div(bR), dT = thH.sub(shade.y).sub(jit.mul(1.5)).div(bT);
      // (FEAT-357: wet, each lobe's peak at most shade.wetMax × the dry one, as the WebGL path's: hairCardMaterial.js cardWetPeak)
      const wMax = float(CARD_WET_MAX);
      const mR = exp(dR.mul(dR).mul(-0.5)).div(bR.mul(2.5066283)).mul(min(1.0, wMax.div(max(wet.add(1).mul(gloss), 1e-3))));
      const mT = exp(dT.mul(dT).mul(-0.5)).div(bT.mul(2.5066283)).mul(min(1.0, wMax.div(wet.mul(0.5).add(1))));
      const nR = sqrt(clamp(cosPhi.mul(0.5).add(0.5), 0.0, 1.0)).mul(0.25);
      const dc = diffuseColor.rgb;
      // (WP-SCALPHAIR2: absorbed twice, the hair's colour to shade.trtTint, as hairCardMaterial.js; was its square root)
      const lobeTRT = pow(max(dc, vec3(1e-4)), vec3(CARD_TRT_TINT)).mul(exp(cosPhi.mul(3.65).sub(3.98)));
      const cosL = sqrt(max(0.0, float(1).sub(sinL.mul(sinL))));
      const lit = clamp(dot(Nn, L).mul(0.5).add(0.5), 0.0, 1.0);
      // (the sun's light where the deep opacity map holds: through the hair in front of it, the strand behind the front one as before)
      const domL = normalize(cameraViewMatrix.mul(vec4(R(DOM_U.uHcDomDir, 'vec3'), 0)).xyz);
      const sh = mix(exp(thick.negate().mul(float(1).sub(self.z.mul(lit)))), exp(strandSh.negate().sub(dom.z.mul(domO))), domW.mul(smoothstep(0.995, 0.9995, dot(L, domL))));
      const lobeOld = vec3(mR.mul(nR).mul(spec.x).mul(gloss)).add(lobeTRT.mul(mT).mul(spec.y));
      // (WP-HAIRSCATTER, FEAT-477: as hairCardMaterial.js HAIR_CARD_LIGHT (its JS twin hairLobes): TT, Zinke's local backscatter and
      // the global multiple scattering by the strands crossed; mixed in by the tier's weight ms2.w, 0 the old shading)
      const w = ms2.w;
      const dcs = max(dc, vec3(1e-4));
      const tt = pow(dcs, vec3(ttI.y));
      const eR = min(spec.x.mul(gloss), 0.95);
      const eTT = tt.mul(ttI.x);
      const eTRT = pow(dcs, vec3(CARD_TRT_TINT)).mul(spec.y.mul(ms2.y));
      const af = min(tt.mul(msI.x), vec3(0.8)), ab = min(eTRT, vec3(0.95));
      const af2 = af.mul(af), q = float(1).div(float(1).sub(af2));
      const eB = ab.mul(af2).mul(q).mul(ab.mul(ab).mul(q).mul(q).add(1)).mul(msI.z);
      const k3 = float(1).sub(eR).div(max(eTT.add(eTRT).add(eB), vec3(1e-4)));
      // (one scale for the three channels, the least: the hue kept)
      const kT = min(float(1), min(k3.x, min(k3.y, k3.z)));
      const bTT0 = shade.z.mul(ms2.z).div(wet.add(1));
      const bTT = sqrt(bTT0.mul(bTT0).add(aa2));
      const dTT = thH.add(shade.x.mul(0.5)).sub(jit).div(bTT);
      const mTT = exp(dTT.mul(dTT).mul(-0.5)).div(bTT.mul(2.5066283));
      const nTT = exp(cosPhi.add(1).mul(ttI.z).negate()).mul(ttI.w);
      const bB = sqrt(bR.mul(bR).add(bT.mul(bT)));
      const thB = thH.sub(shade.x.add(shade.y).mul(0.5));
      const mB = exp(thB.mul(thB).div(bB.mul(bB)).mul(-0.5)).div(bB.mul(2.5066283));
      const nB = max(cosPhi, 0.0).mul(0.5);
      const lobeNew = vec3(mR.mul(nR).mul(spec.x).mul(gloss)).add(kT.mul(lobeTRT.mul(mT).mul(spec.y).add(eTT.mul(mTT.mul(nTT))).add(eB.mul(mB.mul(nB)))));
      const nS = log2(max(sh, 1e-4)).mul(-0.69314718).mul(msI.w);
      const tsc = max(pow(af, vec3(nS)).mul(msI.y).sub(sh), vec3(0));
      const bS = sqrt(bB.mul(bB).add(nS.mul(ms2.x).mul(ms2.x)));
      const mS = exp(thB.mul(thB).div(bS.mul(bS)).mul(-0.5)).div(bS.mul(2.5066283));
      const fS = eTT.add(eTRT).mul(kT).add(eR).mul(0.15915494).add(kT.mul(eB).mul(nB)).mul(mS);
      const lobe = lobeOld.mul(float(1).sub(w)).add(lobeNew.mul(w));
      const sp = Lc.mul(sh).mul(cosL).mul(specK).mul(lobe).add(Lc.mul(cosL).mul(specK).mul(tsc.mul(fS).mul(w)));
      reflectedLight.directSpecular.addAssign(sp.mul(max(out, 0.3).mul(0.65).add(0.35)));
      // (the old backlight scatter, the TT lobe in its place by the weight)
      const bs = pow(clamp(dot(L.negate(), V), 0.0, 1.0), 4.0).mul(spec.z).mul(out.mul(0.75).add(0.25)).mul(float(1).sub(w));
      const lam = abs(dot(Nn, L)).mul(1 / Math.PI);
      reflectedLight.directDiffuse.addAssign(Lc.mul(dc).mul(lam.mul(spec.w).add(bs)).mul(sh));
    },
  });
}
/* ------------------------------------------------------------------ the coat cards ------------------------------------------------------------------ */

const cH = (x) => sinHash(x.mul(127.1).add(311.7));
const cH3 = (p) => sinHash(dot(p, vec3(127.1, 311.7, 74.7)));
const cN = (p) => {
  const i = floor(p);
  const f0 = fract(p);
  const f = f0.mul(f0).mul(f0.mul(-2).add(3));
  const h = (a, b, c) => cH3(i.add(vec3(a, b, c)));
  return mix(mix(mix(h(0, 0, 0), h(1, 0, 0), f.x), mix(h(0, 1, 0), h(1, 1, 0), f.x), f.y), mix(mix(h(0, 0, 1), h(1, 0, 1), f.x), mix(h(0, 1, 1), h(1, 1, 1), f.x), f.y), f.z);
};
const cW = (p) => {
  const i = floor(p), f = fract(p);
  let d = float(1);
  for (let x = -1; x <= 1; x++)
    for (let y = -1; y <= 1; y++)
      for (let z = -1; z <= 1; z++) {
        const o = vec3(x, y, z);
        const r = o.add(vec3(cH3(i.add(o)), cH3(i.add(o).add(1.3)), cH3(i.add(o).add(2.7))).mul(0.8)).sub(f);
        d = min(d, dot(r, r));
      }
  return sqrt(d);
};
/** GLSL's smoothstep with its edges reversed (e0 > e1), as 1 − smoothstep(e1, e0, x). */
const rsmooth = (e0, e1, x) => float(1).sub(smoothstep(e1, e0, x));
/**
 * render/furShade.js COAT_PATTERN_GLSL's coatBelly (WP-ONELOOK, FEAT-469): the belly's pale share at a part (0 trunk,
 * 1 leg, 2 head, 3 tail, 4 muzzle, 5 mane, 6 pale) and the part's normal's y. Nodes in, a node out.
 */
export const coatBellyTsl = (part, ny) =>
  select(part.lessThan(0.5), float(1).sub(smoothstep(-0.6, -0.15, ny)), select(part.lessThan(1.5), float(0.15), select(part.greaterThan(3.5).and(part.lessThan(4.5)), float(0.85), float(0))));
/**
 * render/furShade.js COAT_PATTERN_GLSL's coatStripe on this path (WP-ONELOOK, FEAT-469): the stripe colour's share at P
 * (the body's own units, the part's frame), along, part, ny, pattern (1 a tabby, 2 a tiger, 3 a leopard). The cats'
 * shells (render/tslFur.js furShellNode) and their coat cards' and fins' (coatCardNode) the one function. Call it inside
 * a colour's Fn (its If chain). → a node 0..1.
 */
export function coatStripeTsl(P, along, part, ny, pattern) {
  const st = float(0).toVar('tsl_coatSt');
  If(pattern.greaterThan(0.5).and(pattern.lessThan(1.5)), () => {
    // a tabby: mackerel stripes across the flanks, rings on the legs and the tail
    const u = along.mul(7).add(cN(P.mul(3)).mul(1.3));
    const s0 = smoothstep(0.3, 0.75, sin(u.mul(3.14159)));
    st.assign(select(part.lessThan(0.5), s0.mul(smoothstep(-0.45, 0.0, ny).mul(0.85).add(smoothstep(0.6, 0.9, ny).mul(0.15))), s0));
  })
    .ElseIf(pattern.greaterThan(1.5).and(pattern.lessThan(2.5)), () => {
      // a tiger: narrow black stripes, forked and broken, none on the white
      const u = along.mul(9).add(cN(P.mul(2.5)).mul(1.7)).add(cN(P.mul(9)).mul(0.5));
      const s0 = smoothstep(0.7, 0.86, abs(sin(u.mul(3.14159)))).mul(step(0.3, cN(P.mul(vec3(5, 1.5, 5)).add(7))));
      st.assign(select(part.lessThan(0.5), s0.mul(smoothstep(-0.55, -0.15, ny)), s0));
    })
    .ElseIf(pattern.greaterThan(2.5), () => {
      // a leopard: rosettes (a broken ring round a darker middle), plain spots on the legs and the head
      const d = cW(P.mul(select(part.lessThan(0.5), float(9), float(14))));
      const ros = rsmooth(0.34, 0.26, d).sub(rsmooth(0.2, 0.12, d).mul(0.6)).mul(step(0.25, cN(P.mul(30))));
      st.assign(select(part.lessThan(0.5), ros, rsmooth(0.3, 0.2, d)));
    });
  return clamp(select(part.greaterThan(4.5), float(0), st), 0.0, 1.0);
}
/**
 * render/coatCards.js coatCardMaterial on n: the card cut into tapering strands (each its own length), darker at the
 * root; pattern 1 a Holstein's patches, 2 a dapple grey's dapples by where its root lies; 11..13 (WP-ONELOOK) a cat's
 * tabby, tiger or leopard pattern by its aCq, the shells' own function (coatStripeTsl). (Its vertex colour taken in
 * here, before the pattern, as the GLSL's diffuseColor has it.) WP-COATSHADOW: in three's WebGPU shadow pass the colour node
 * is render/cardShadows.js coatCardDepth's (the same strands cut, the rest dithered at shadows.json cards.coatOpacity), not
 * the colour pass's (whose material colour that pass's own material does not have); the card is not moved before
 * skinning, so its place there is three's own.
 */
export function coatCardNode(m, n, strands) {
  const U = m.userData.coat;
  const pattern = U ? R(U.uPattern, 'float') : float(0);
  const patch = U ? R(U.uPatch, 'color') : vec3(0.03);
  const vCu = varying(attribute('aCu', 'vec3'));
  const vCP = varying(positionLocal);
  // (WP-ONELOOK: a cat's cards and fins, uPattern 10 + its coat's: the pattern's inputs by vertex, aCq (the part + 10 × its
  // axis, its normal's y, its scale, its offset along); read only on those materials, whose geometries carry it)
  const cat = (U?.uPattern?.value ?? 0) > 10.5;
  const vCq = cat ? varying(attribute('aCq', 'vec4')) : null;
  const vc = m.vertexColors ? vertexColor() : vec4(1);
  n.vertexColors = false;
  // (the card cut into strands, each its own length, tapering to its tip: the colour's and the shadow's)
  const strandCut = () => {
    const sx = vCu.x.mul(strands);
    const sid = floor(sx);
    const sl = cH(sid.add(vCu.z.mul(97))).mul(0.45).add(0.55);
    const along = vCu.y.div(sl);
    const shw = float(1).sub(along).mul(0.42).add(0.05);
    If(along.greaterThan(1).or(abs(fract(sx).sub(0.5)).greaterThan(shw)), () => Discard());
    return { sid, along };
  };
  const shadowOpacity = Fn(() => {
    strandCut();
    If(float(CARDS.coatOpacity).lessThanEqual(cardIgn(screenCoordinate.xy)), () => Discard());
    return vec4(0, 0, 0, 1);
  })();
  // (WP-FURCLOSE2: the strand's way on the screen and how far along it, for its highlight)
  const pT = property('vec3', 'tsl_ccT'), pAlong = property('float', 'tsl_ccAlong');
  // (WP-FURCLOSE3: a fin, not a card: its strands thinner, their tips fading, shaded with its normal towards the eye, less shine)
  const isFin = vCu.z.greaterThan(1.5);
  const colour = Fn(() => {
    // (WP-FURCLOSE2: soft strands, render/coatCards.js's: the derivatives first, its coverage across by its width over the
    // pixel and along to its tip, cut against a still dither (no MSAA on this path); a fin only at the outline and close up)
    const sx = vCu.x.mul(strands);
    const wx = max(fwidth(sx), FRINGE.soft).toVar('tsl_ccWx');
    const wy = max(fwidth(vCu.y), 1e-4).toVar('tsl_ccWy');
    pT.assign(normalize(dFdx(positionView).mul(dFdx(vCu.y)).add(dFdy(positionView).mul(dFdy(vCu.y))).add(vec3(1e-7))));
    const sid = floor(sx);
    const sl = cH(sid.add(vCu.z.mul(97))).mul(0.45).add(0.55);
    const along = vCu.y.div(sl);
    const shw = float(1).sub(along).mul(0.42).add(0.05).mul(select(isFin, float(FRINGE.width), float(1)));
    const a0 = clamp(shw.sub(abs(fract(sx).sub(0.5))).div(wx).add(0.5), 0.0, 1.0).mul(clamp(sl.sub(vCu.y).div(wy).add(0.5), 0.0, 1.0));
    const sil = float(1).sub(abs(dot(surfaceNormalView(), normalize(positionView))));
    const fin = smoothstep(FRINGE.sil[0], FRINGE.sil[1], sil).mul(float(1).sub(smoothstep(FRINGE.near, FRINGE.far, length(positionView))));
    const a = select(isFin, a0.mul(fin).mul(float(1).sub(smoothstep(1 - FRINGE.tip, 1.0, along))), a0);
    If(a.lessThanEqual(cardIgn(screenCoordinate.xy)), () => Discard());
    pAlong.assign(clamp(along, 0.0, 1.0));
    let c = materialColor.rgb.mul(vc.rgb);
    if (cat) {
      // (WP-ONELOOK: the shells' own stripes and spots at the card's own place in its part's frame, off its pale belly)
      const ax = step(9.5, vCq.x), part = vCq.x.sub(ax.mul(10));
      const P = vCP.div(max(vCq.z, 1e-4));
      const along = select(ax.lessThan(0.5), P.z, P.y).add(vCq.w);
      c = mix(c, patch, coatStripeTsl(P, along, part, vCq.y, pattern.sub(10)).mul(float(1).sub(coatBellyTsl(part, vCq.y))));
    } else {
      const nP = cN(vCP.mul(2.4).add(3.1)).mul(0.72).add(cN(vCP.mul(7.5).add(1.7)).mul(0.28));
      const holstein = mix(c, patch, smoothstep(0.5, 0.53, nP));
      const dapple = mix(c.mul(1.1), c.mul(0.68), smoothstep(0.28, 0.55, cW(vCP.mul(10))));
      c = select(pattern.greaterThan(1.5), dapple, select(pattern.greaterThan(0.5), holstein, c));
    }
    c = c.mul(pAlong.mul(1 - FRINGE.ao).add(FRINGE.ao)).mul(cH(sid.mul(7.3).add(vCu.z.mul(31))).mul(0.2).add(0.9));
    return vec4(c, 1);
  })();
  n.colorNode = shadowOr(colour, shadowOpacity);
  n.alphaToCoverage = false;
  // (WP-FURCLOSE3: a fin seen edge on at the outline: its normal turned towards the eye, fringe.face, no white grazing sheen)
  n.normalNode = select(isFin, normalize(surfaceNormalView().add(positionViewDirection.mul(FRINGE.face))), surfaceNormalView());
  // the light: three's (the probes, the caustics), and (WP-FURCLOSE2) two lobes along the strand, rules fur.json fringe.kk
  const KK = FRINGE.kk;
  return litWith(n, {
    probe: true,
    direct: (d, b, base) => {
      const { lightDirection: L, lightColor: Lc, reflectedLight } = d;
      const t1 = dot(pT, normalize(L.add(positionViewDirection)));
      const sn = max(sqrt(max(0.0, float(1).sub(t1.mul(t1)))), 1e-6);
      const nl = clamp(dot(surfaceNormalView(), L).mul(0.5).add(0.5), 0.0, 1.0);
      const spec = vec3(pow(sn, KK[0]).mul(KK[1])).add(diffuseColor.rgb.mul(pow(sn, KK[0] * 0.35).mul(KK[2])));
      reflectedLight.directSpecular.addAssign(Lc.mul(nl).mul(spec).mul(pAlong.mul(0.65).add(0.35)).mul(select(isFin, float(FRINGE.shine), float(1))));
      return causticDirect(d, b, base);
    },
  });
}

/* ------------------------------------------------------------------- the eye ------------------------------------------------------------------- */

/**
 * (WP-EYES2, FEAT-477) the key light's shadow at a point of the eye: () → a float node, 1; WP-FACELIGHT's close shadow map sets
 * EYE_KEY_SHADOW.node (WebGL's hook: operator/eyeShade.js EYE_KEY_SHADOW_HOOK).
 */
export const EYE_KEY_SHADOW = { node: () => float(1) };
/**
 * (WP-EYES2) operator/eyeShade.js eyKeyL: the key light on the ball (N view-space normal, T the iris's outward way (any length, 0
 * off it), r the radius in the iris's, F the fibres' height; K uEyK, C uEyC). → { add: × the albedo as light, dark: the albedo × 1 - dark }.
 */
export function eyeKeyNode(N, T, r, F, K, C) {
  const KS = EYES.key.scatter, KC = EYES.key.caustic;
  const on = step(1e-6, C.w);
  const L = normalize(cameraViewMatrix.mul(vec4(K.xyz, 0)).xyz);
  const nl = dot(N, L), Lt = L.sub(N.mul(nl)), sl = length(Lt), k = EYE_KEY_SHADOW.node();
  const ws = smoothstep(1, 1.1, r);
  const g = smoothstep(KC.grazing[0], KC.grazing[1], sl).mul(smoothstep(KC.enter[0], KC.enter[1], nl)).mul(smoothstep(KC.ring[0], KC.ring[1], r)).mul(float(1).sub(ws));
  const fa = dot(T, Lt).negate().div(max(length(T).mul(sl), 1e-6));
  const wrap = clamp(nl.add(KS.wrap).div(1 + KS.wrap), 0, 1).sub(max(nl, 0));
  const scat = vec3(...KS.color.map((c) => c * KS.amount)).mul(wrap).mul(ws);
  const crescent = g.mul(pow(max(fa, 0), mix(KC.spread[0], KC.spread[1], sl))).mul(F.sub(0.5).mul(KC.fibres).add(1)).mul(KC.gain);
  return { add: C.xyz.mul(k).mul(scat.add(crescent)).mul(on), dark: g.mul(max(fa.negate(), 0)).mul(KC.dark).mul(C.w).mul(k).mul(on) };
}

const E = SKIN.eye, ME = SKIN.mhEye;
/**
 * operator/skinA6.js mhEyeShader on n (MakeHuman's eye): the cornea shell's patch left out, the iris seen through the
 * cornea (its uv moved by the refracted view, eyeShade 2), the limbal ring by the view's angle and the cornea's gloss
 * over the iris (eyeShade 1). uA6 the tier's switches, as on WebGL. WP-HEADGPU: with the figure's uEyP on the material
 * (operator/mhEyesTeeth.js puts it on userData) the pupil by the light and the white reddened (operator/eyeShade.js EYE_MH).
 * (WP-EYES2) with its uEyK, uEyC the key light on it (eyeKeyNode: the white's scattering, the iris's caustic), eyeShade 2.
 */
export function eyeNode(m, n) {
  const A6 = R(A6_UNIFORM, 'vec4');
  const k = E.iris / ME.irisR;
  const uvN = varying(attribute('uv', 'vec2'));
  const er = property('float', 'tsl_eyeEr');
  const KC = m.userData?.uEyK && m.userData?.uEyC ? [R(m.userData.uEyK, 'vec4'), R(m.userData.uEyC, 'vec4')] : null;
  const kAdd = property('vec3', 'tsl_eyeKey');
  n.colorNode = Fn(() => {
    const cornea = vec2(...ME.cornea);
    If(length(uvN.sub(cornea)).lessThan(ME.corneaR), () => Discard());
    const a = vec2(...ME.irises[0]), b = vec2(...ME.irises[1]);
    const mid = select(dot(uvN.sub(a), uvN.sub(a)).lessThan(dot(uvN.sub(b), uvN.sub(b))), a, b);
    const q = uvN.sub(mid).mul(k);
    const r = length(q).div(E.iris);
    er.assign(r);
    const Nv = normalize(normalView), V = positionViewDirection, P = positionView;
    const dp1 = dFdx(P), dp2 = dFdy(P), du1 = dFdx(uvN), du2 = dFdy(uvN);
    const dp2p = cross(dp2, Nv), dp1p = cross(Nv, dp1);
    const det = dot(dp1, dp2p);
    const Tu = dp2p.mul(du1.x).add(dp1p.mul(du2.x)), Tv = dp2p.mul(du1.y).add(dp1p.mul(du2.y));
    const Rr = refract(V.negate(), Nv, 1 / E.ior);
    const off = Rr.mul(float(E.depth).mul(max(0.0, float(1).sub(r.mul(r)))).div(max(dot(Rr, Nv).negate(), 0.25)));
    const dUv = clamp(vec2(dot(Tu, off), dot(Tv, off)).div(select(abs(det).greaterThan(1e-20), det, float(1))), -0.05, 0.05);
    const on = step(1.5, A6.y).mul(step(r, 1.12)).mul(step(1e-20, abs(det)));
    let uvE = uvN.add(dUv.mul(float(1).sub(smoothstep(1.0, 1.12, r))).mul(on));
    const EP = m.userData?.uEyP ? R(m.userData.uEyP, 'vec4') : null;
    if (EP) {
      // (EYE_MH.uv: the texture's pupil remapped radially to the one wanted, the iris's fibres squeezed, not cut)
      const p0 = float(EYES.mhPupil), p1 = clamp(select(EP.x.greaterThan(0), EP.x.div(EYES.pupil.base), float(1)).mul(0.145 / E.iris), 0.15, 0.8);
      const r2 = select(r.lessThan(p1), r.mul(p0).div(p1), p0.add(r.sub(p1).mul(float(1).sub(p0)).div(float(1).sub(p1))));
      uvE = select(r.lessThan(1).and(r.greaterThan(1e-4)), mid.add(uvE.sub(mid).mul(r2.div(max(r, 1e-4)))), uvE);
    }
    let c = materialColor.rgb.mul(m.map ? texture(m.map, uvE).rgb : vec3(1));
    // (EYE_MH.red: tiredness and crying redden the white)
    if (EP) c = mix(c, c.mul(vec3(...EYES.tired.whiteTint)), clamp(EP.y.mul(EYES.tired.white).add(EP.z), 0.0, 1.0).mul(0.7).mul(smoothstep(1.0, 2.1, r)));
    const nv = clamp(dot(Nv, V), 0.0, 1.0);
    const lr = r.sub(1).div(E.limbalWidth / E.iris);
    c = c.mul(float(1).sub(float(E.limbal).mul(exp(lr.mul(lr).negate())).mul(float(1).sub(nv).mul(0.45).add(0.55)).mul(step(0.5, A6.y))));
    // (WP-EYES2: the key light on it, the figure's uEyK, uEyC on the material: the white's scattering, the iris's caustic)
    if (KC) {
      const T = Tu.mul(uvN.sub(mid).x).add(Tv.mul(uvN.sub(mid).y)).div(select(abs(det).greaterThan(1e-20), det, float(1))).mul(on);
      const kl = eyeKeyNode(Nv, T, r, float(0.5), KC[0], KC[1]);
      const close = step(1.5, A6.y);
      kAdd.assign(c.mul(kl.add).mul(close));
      c = c.mul(float(1).sub(kl.dark.mul(close)));
    }
    return vec4(c, 1);
  })();
  if (KC) n.emissiveNode = kAdd;
  n.roughnessNode = mix(materialReference('roughness', 'float'), mix(float(E.scleraRough), float(E.corneaRough), float(1).sub(smoothstep(1.0, 1.15, er))), step(0.5, A6.y));
  return withProbes(n);
}

/* --------------------------------------------------------------- the skin --------------------------------------------------------------- */

// (the skin's pores, its surface and its light: render/tslSkin.js, WP-WGPU3C; the stage-2 average of the regions, skinPores, is gone)

/**
 * The bones and veins through the skin (FEAT-379; render/skinRelief.js reliefGLSL and reliefAt, the same lines and profile):
 * F a list of lines (skinRelief.js RELIEF_FEATURES, or the hands' own), p the bind pose's position, rg the region (aG.x), k the
 * groups' amounts (vec4: bones, ribs, hips, veins) → { h: the height (m), v: the veins' share of it }. Unrolled, each line
 * gated by its region (a select, no branch).
 */
export function skinReliefNode(F, p, rg, k) {
  const q = vec3(abs(p.x), p.y, p.z).toVar();
  const side = RELIEF_RULES.side;
  const K = [k.x, k.y, k.z, k.w];
  let h = float(0), v = float(0);
  for (const f of F) {
    const a = vec3(...f.a), n = vec3(...f.axis);
    const pa0 = q.sub(a);
    const s = smoothstep(side[0], side[1], dot(pa0, n));
    const pa = pa0.sub(n.mul(dot(pa0, n)));
    const ba0 = [f.b[0] - f.a[0], f.b[1] - f.a[1], f.b[2] - f.a[2]];
    const db = ba0[0] * f.axis[0] + ba0[1] * f.axis[1] + ba0[2] * f.axis[2];
    const baA = ba0.map((x, i) => x - f.axis[i] * db), bb = Math.max(baA[0] ** 2 + baA[1] ** 2 + baA[2] ** 2, 1e-8);
    const ba = vec3(...baA);
    const t = clamp(dot(pa, ba).div(bb), 0.0, 1.0);
    const e = pa.sub(ba.mul(t));
    const on = step(abs(rg.sub(f.region)), 0.5);
    const x = K[f.group].mul(f.h).mul(exp(dot(e, e).div(-(f.w * f.w)))).mul(s).mul(on);
    h = h.add(x);
    if (f.group === 3) v = v.add(x);
  }
  return { h, v };
}

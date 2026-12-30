import * as THREE from 'three';
import {
  Fn, float, vec2, vec3, vec4, attribute, varying, property, If, Discard, materialReference, reference, texture, uv, buffer, mat4, instanceIndex,
  referenceAttribute, instancedBufferAttribute, instancedDynamicBufferAttribute, transformNormal, positionLocal, positionGeometry, normalGeometry, normalLocal,
  normalViewGeometry, positionView, positionViewDirection, cameraWorldMatrix, frontFacing, diffuseColor, materialMetalness, mix, smoothstep, clamp, floor,
  fract, dot, normalize, abs, max, min, pow, sin, cos, sqrt, atan, step, select, dFdx, dFdy, fwidth, length, cross, mod, screenCoordinate,
  modelViewMatrix,
} from 'three/tsl';
import FUR_RULES from '../files/rules/fur.json' with { type: 'json' };
import { FEATHER_TRACE } from '../sim/featherCoat.js';
import { litWith, surfaceNormalView, shadowOr, shellShadow, shellCastPosition } from './tslLook.js';
import { furWeather, furLit, furProps, strandTangent, cutOut } from './tslGroom.js';
import { FUR_CLOSE, FUR_SHORT } from './furClose.js';

/**
 * The creatures' fur shells and the birds' feather cards on the WebGPU path (WP-WGPU3A, FEAT-332 stage 3;
 * docs/engine/rendering/renderer-core.md "The fur shells and feather cards on WebGPU"; gpuPath.json `ported` 'dogs:39' and
 * 'animals:56' tsl:fur, 'feathers:card' tsl:feathers). Each mirrors its GLSL patch and reads the same uniforms, so the code
 * that drives them (the weather, the wind, the coat's trace map, the feathers' per-card attributes) is the same on both paths:
 *
 *   furShellNode(m, n, kind)   a dog's (render/dogs.js) or an animal's (render/animals.js furMaterial) shells: each shell out
 *                              along the normal by its instance's aShell, drooping; merged (one draw of a creature's fur,
 *                              render/furGroom.js) its groom by vertex (length, density, clump, curl, the comb's lean), the
 *                              mood's fur up and the winter coat, the coat's trace map read at the vertex (wet, mud, sand,
 *                              stains, snow), the wind's bend after skinning; the strands cut out of each shell, the coat's
 *                              colours by part and pattern (a tiger's stripes, a leopard's rosettes), the groom's paint and
 *                              markings; furShade.js FUR_FRAG_COLOUR, FUR_FRAG_LIGHT's lobes and backlight along the strand
 *                              and furSelfShadow (the coat's own shade) on the merged coat, as the GLSL has them only there.
 *                              The uniforms: material.userData.furU (render/dogs.js, render/animals.js furMaterial).
 *   featherCardNode(m, n, surface)  the feathers' cards (render/feathers.js cardMaterial): the vane arched and bent by its
 *                              kind, a contour feather's lift and flutter, wet narrower and drooping, before its card's
 *                              matrix; its outline, barbs, splits, wet clumps and shell strands cut out (featherCut); its
 *                              colours, bars, tip, rachis, the per-card trace (aTrace: the stain in its colour, mud, sand,
 *                              snow), the stack's occlusion; light through the vane, the film's colour and shine, a small
 *                              bird's rim; the fur's weather and lobes along the barbs. surface: the library's MAT_FRAG
 *                              (tslMaterials.js matSurface: the card is matUnique('organic')). The uniforms:
 *                              material.userData.featherU (featherUniforms, with uCoatWx).
 *
 * The edge: discards (opaque cut-outs; no alpha to coverage on either). Their shadows on this path (WP-COATSHADOW): three's
 * shadow pass takes no customDepthMaterial; it draws each caster with a material of its own that runs only the caster's
 * castShadowPositionNode (else its positionNode) and its colour node's alpha, not its setupPosition. So each port gives that
 * pass what the GLSL's depth material draws: the shells out (render/furShadow.js furShellDepth: skinned as an offset,
 * tslLook.js shellCastPosition) dithered by how far out (shellShadow), only where the mesh casts its shells' depth now
 * (shellCastOn: the tiers whose cards cast); the feather bent before its matrix as 'feathers:depth' (VERT_BEGIN whole:
 * the arch, the bend, the lift and flutter, wet) with its cut-out, a shell's card none. Their vertex uniforms bound to the
 * node material (reference(path, type, n)): a materialReference would look for them on the shadow pass's own material.
 */

const FR = (k, t) => materialReference(`userData.furU.${k}.value`, t);
const FU = (k, t) => materialReference(`userData.featherU.${k}.value`, t);
// (WP-COATSHADOW: a uniform bound to the node material n itself, for what three's shadow pass draws too)
const FUn = (n, k, t) => reference(`userData.featherU.${k}.value`, t, n);
// furGroom.js gH / dogs.js and animals.js fh: the 3-D hash (fh, vn, worley, lum, upOf shared with render/tslBeastShell.js)
export const fh = (p) => fract(sin(dot(p, vec3(127.1, 311.7, 74.7))).mul(43758.5453));
// furGroom.js gN / animals.js vn: value noise
export const vn = (p) => {
  const i = floor(p), f0 = fract(p);
  const f = f0.mul(f0).mul(f0.mul(-2).add(3));
  const h = (a, b, c) => fh(i.add(vec3(a, b, c)));
  return mix(mix(mix(h(0, 0, 0), h(1, 0, 0), f.x), mix(h(0, 1, 0), h(1, 1, 0), f.x), f.y), mix(mix(h(0, 0, 1), h(1, 0, 1), f.x), mix(h(0, 1, 1), h(1, 1, 1), f.x), f.y), f.z);
};
// animals.js worley: the nearest of the 27 cells' jittered points
export const worley = (p) => {
  const i = floor(p), f = fract(p);
  let d = float(1);
  for (let x = -1; x <= 1; x++)
    for (let y = -1; y <= 1; y++)
      for (let z = -1; z <= 1; z++) {
        const o = vec3(x, y, z), io = i.add(o);
        const r = o.add(vec3(fh(io), fh(io.add(1.3)), fh(io.add(2.7))).mul(0.8)).sub(f);
        d = min(d, dot(r, r));
      }
  return sqrt(d);
};
/** GLSL's smoothstep with its edges reversed (e0 > e1), as 1 − smoothstep(e1, e0, x): the same curve, defined in WGSL. */
const rsmooth = (e0, e1, x) => float(1).sub(smoothstep(e1, e0, x));
export const lum = (c) => dot(c, vec3(0.3, 0.59, 0.11));
/** The world's up of the geometry's own normal (unflipped: the GLSL's vFurUp from transformedNormal, vNormal). */
export const upOf = () => normalize(cameraWorldMatrix.mul(vec4(normalViewGeometry, 0)).xyz).y;

/* --------------------------------------------------------------- the fur shells --------------------------------------------------------------- */

/* (WP-HUMANLABFIX: the close rungs' round strands, render/furClose.js FUR_CLOSE_GLSL's port; fur.json close) */
const FC0 = FUR_CLOSE;
/** (interleaved gradient noise: a dither by the pixel; render/furClose.js fcIgn) */
const fcIgn = (p) => fract(fract(dot(p, vec2(0.06711056, 0.00583715))).mul(52.9829189));

/**
 * The close rungs' strands on the WebGPU path (WP-HUMANLABFIX, WP-FURCLOSE2; render/furClose.js FUR_CLOSE_GLSL's fcStrand
 * and furCloseGlsl, here and not there: furClose.js is the WebGL path's too, which loads no TSL; used by furShellNode and
 * render/tslBeastShell.js). Call inside the colour's Fn, before any discard (its derivatives): gP, D, s nodes; q, len the
 * colour's vars (toVar), reassigned to the round strand's where the pixel is at the close rung. Each old cell (a whole
 * strand's place) takes the close rung or the old cut by its hash, the fine or coarse round strands likewise (no pixel
 * speckle); the strand's coverage by its distance over the pixel, cut against a still dither (this path draws no MSAA:
 * no alpha to coverage); the undercoat a soft mottle. L (optional, WP-FURCLOSE3): the fur's length there (m): where it is
 * short (fur.json short) a fine grain in place of the round strands (render/furClose.js shortCoatGlsl's port). → { close
 * (bool), cut (bool; only where close), ao (× the colour), vary(x) (the strand's shade: the close rung's, else x) }.
 */
export function furCloseTsl(gP, D, s, q, len, L = null) {
  const p0 = gP.mul(D);
  const q0 = floor(p0);
  // (the pixel in fine cells: the derivatives first)
  const pf = max(length(fwidth(p0)).mul(FC0.fine), 1e-5).toVar('tsl_fcPf');
  const close = float(1).sub(smoothstep(FC0.near, FC0.far, length(positionView))).greaterThan(fh(q0.add(7.7)));
  const fineOn = smoothstep(FC0.px[0], FC0.px[1], float(1).div(pf)).greaterThan(fh(q0.add(5.1)));
  const S = D.mul(select(fineOn, float(FC0.fine), float(1)));
  const w = select(fineOn, pf, pf.div(FC0.fine));
  const p = gP.mul(S);
  const qc = floor(p);
  const lc = float(FC0.len[0]).add(fh(qc).mul(FC0.len[1]));
  const f = fract(p).sub(0.5).sub(vec3(fh(qc.add(1.3)), fh(qc.add(2.7)), fh(qc.add(4.1))).sub(0.5).mul(FC0.jitter));
  const t = s.div(max(lc, 0.05));
  const r = float(FC0.r).mul(float(1).sub(clamp(t, 0.0, 1.0).mul(FC0.taper)));
  const d = length(f);
  const a = clamp(r.sub(d).div(max(w, r.mul(FC0.soft))).add(0.5), 0.0, 1.0).mul(float(1).sub(smoothstep(1 - FC0.tip, 1.0, t)));
  const on = s.greaterThan(0.01);
  const off = a.lessThanEqual(fcIgn(screenCoordinate.xy));
  const ec = clamp(d.div(max(r, 1e-4)), 0.0, 1.0);
  const aoS = mix(FC0.ao[0], 1.0, smoothstep(0.0, FC0.ao[1], s)).mul(float(1).sub(ec.mul(ec).mul(FC0.round)));
  const ao = select(close, select(on, aoS, float(FC0.ao[0])), float(1));
  const mottle = vn(gP.mul(S).mul(FC0.mottle));
  if (!L) {
    q.assign(select(close.and(on), qc, q));
    len.assign(select(close.and(on), lc, len));
    return { close, cut: close.and(on).and(off), ao, vary: (x) => select(close.and(on.not()), mottle, x) };
  }
  // (WP-FURCLOSE3: the short coat, a fine grain where the fur is short, by a smooth noise: no squares)
  const SC = FUR_SHORT;
  const short = close.and(float(1).sub(smoothstep(SC.len[0], SC.len[1], L)).greaterThan(vn(gP.mul(D).mul(0.7).add(9))));
  const pg = gP.mul(D).mul(SC.grain);
  const g = vn(pg).mul(0.6).add(vn(pg.mul(2.7).add(5.3)).mul(0.4));
  const covS = clamp(g.sub(mix(1 - SC.cover[0], 1 - SC.cover[1], s)).div(max(pf.mul(SC.grain / FC0.fine), SC.soft)).add(0.5), 0.0, 1.0);
  const offS = covS.lessThanEqual(fcIgn(screenCoordinate.xy));
  const aoShort = mix(FC0.ao[0], 1.0, smoothstep(0.0, FC0.ao[1], s));
  q.assign(select(short, floor(pg), select(close.and(on), qc, q)));
  len.assign(select(close.and(on), lc, len));
  return {
    close,
    cut: close.and(on).and(select(short, offS, off)),
    ao: select(short, aoShort, ao),
    vary: (x) => select(short, g, select(close.and(on.not()), mottle, x)),
  };
}


const CLUMP = FUR_RULES.clump;
const SHADOW = FUR_RULES.shadow;
const LEG = FUR_RULES.dogLeg;
/** Each kind's droop (the GLSL's: dogs.js groomVertex(0.35), animals.js groomVertex(0.3)) and strands' density. */
export const FUR_KINDS = { dog: { droop: 0.35, density: 220 }, animal: { droop: 0.3, density: null } };

/**
 * The coat's trace map at the vertex (furGroom.js COAT_VERTEX): its texel aCtUv in the map (uCt, swapped by
 * render/coatTraceFx.js; nearest as the map is, so each tap is the cell's own value). key: the material's userData holding
 * uCt and uCtOn ('furU' the merged fur's; 'coatU' a near hoofed beast's own copy of its hide, render/tslBeastShell.js); ref:
 * how uCtOn is read (materialReference; the fur shells' bound to their node material, for the shadow pass: WP-COATSHADOW).
 * → { A: vCtA, B: vCtB } (zero off).
 */
export function coatTrace(key = 'furU', ref = materialReference) {
  const U = ref(`userData.${key}.uCtOn.value`, 'vec4');
  const holder = (m) => m.userData[key]?.uCt;
  const on = step(0.5, U.x);
  const q = attribute('aCtUv', 'vec2').add(0.5).div(U.y);
  const taps = [];
  const tap = (p) => {
    const t = texture(CT_STAND_IN, p, float(0));
    t.setUpdateMatrix?.(false);
    taps.push(t);
    return t;
  };
  const a = tap(q.mul(0.5));
  const b = tap(vec2(q.x.mul(0.5).add(0.5), q.y.mul(0.5)));
  const s = tap(vec2(q.x.mul(0.5), q.y.mul(0.5).add(0.5))).x;
  const A = vec4(max(a.x, a.y.mul(0.7)), a.y, a.z, a.w).mul(on);
  const B = vec4(pow(b.rgb.mul(b.rgb), vec3(2.2)).mul(mix(1.0, 0.5, b.w)), s).mul(on);
  return { A, B, on, follow: (m) => taps.forEach((t) => t.onRenderUpdate(() => {
    const v = holder(m)?.value;
    if (v && t.value !== v) t.value = v;
  })) };
}
/** The coat map's stand-in until a creature has its own (as furGroom.js CT_BLANK: one clear texel, nearest). */
const CT_STAND_IN = (() => {
  const t = new THREE.DataTexture(new Uint8Array([0, 0, 0, 0]), 1, 1);
  t.needsUpdate = true;
  return t;
})();

/** furShade.js furSelfShadow(shell, '1.0') by the light L: the strands deep in the coat on its side away from it darker. */
const selfShade = (shell, L) => {
  const o = clamp(shell, 0.0, 1.0);
  return mix(SHADOW.self, 1.0, clamp(o.add(0.5).add(dot(surfaceNormalView(), L).mul(0.5)), 0.0, 1.0));
};

/** render/dogs.js and render/animals.js furMaterial's patch ('dogs:39', 'animals:56') on n. kind: 'dog' | 'animal'. */
export function furShellNode(m, n, kind = 'dog') {
  const U = m.userData.furU;
  const merged = !!U?.uFlow;
  // (WP-COATSHADOW: the vertex stage's uniforms bound to n, the shells' own material: three's WebGPU shadow pass draws the
  // castShadowPositionNode below with a material of its own, where a materialReference finds no userData.furU)
  const FN = (k, t) => reference(`userData.furU.${k}.value`, t, n);
  const K = FUR_KINDS[kind] ?? FUR_KINDS.dog;
  const aShell = attribute('aShell', 'float');
  const pos = positionGeometry, nrm = normalGeometry;
  let disp, gFur = null, ct = null, aFurA = null, flow = null;
  const vA = varying(vec4(pos, aShell)); // (vFP, vShell)
  let vB, vGroom = null, vGCol = null, vCtA = null, vCtB = null, vE = null, vFurA = null, vPb = null, vHT = null, vPT = null;
  if (!merged) {
    // (× its own share by vertex, aFurK: the face's short fur, render/furClose.js shortFaceFur)
    const uFur = FN('uFur', 'float').mul(attribute('aFurK', 'float'));
    disp = nrm.mul(aShell).mul(uFur).sub(vec3(0, aShell.mul(aShell).mul(uFur).mul(K.droop), 0));
    // (w: the fur's length here, WP-FURCLOSE3: the close rung's short coat, furCloseTsl)
    vB = varying(vec4(nrm, uFur));
    // (WP-FURCLOSE2: the strand's way in the view, for its highlight: dogs.js and animals.js furVertTan's, the instances identity)
    vPT = varying(modelViewMatrix.mul(vec4(nrm.sub(vec3(0, aShell.mul(K.droop * 2), 0)), 0)).xyz);
  } else {
    // (furGroom.js groomOffset: the groom, the mood's fur up, the winter coat, the map's wet)
    aFurA = attribute('aFurA', 'vec4');
    const aGroom = attribute('aGroom', 'vec4'), aComb = attribute('aComb', 'vec4'), aGCol = attribute('aGCol', 'vec4');
    const wx = FN('uFurWx', 'vec2'), mood = FN('uFurMood', 'vec2'), cw = FN('uCoatWx', 'vec3');
    flow = FN('uFlow', 'vec3');
    ct = coatTrace('furU', (p, t) => reference(p, t, n));
    const gWet = clamp(max(wx.x, ct.A.x), 0.0, 1.0);
    const gPart = floor(aFurA.y.add(0.5));
    const gRaise = clamp(mood.x, 0.0, 3.0).mul(select(gPart.lessThan(0.5), smoothstep(0.1, 0.7, nrm.y), select(abs(gPart.sub(3)).lessThan(0.5), mood.y.add(1), float(0))));
    gFur = aFurA.x.mul(aGroom.x).mul(float(1).sub(gWet.mul(0.25))).mul(gRaise.mul(1.6).add(1)).mul(clamp(cw.z, 0.0, 1.0).mul(0.45).add(1));
    const gDir = nrm.add(aComb.xyz.mul(1.2)).sub(vec3(0, gWet.mul(0.5), 0));
    disp = gDir.mul(aShell).mul(gFur).sub(vec3(0, aShell.mul(aShell).mul(gFur).mul(float(K.droop).mul(float(1).sub(min(1.0, gRaise))).add(gWet.mul(0.5))), 0));
    vGroom = varying(vec4(aGroom.x, aGroom.y, clamp(aGroom.z.add(gWet.mul(0.6)), 0.0, 1.0), aGroom.w));
    vGCol = varying(aGCol);
    vB = varying(vec4(nrm, aComb.w)); // (vFN, vMark)
    vCtA = varying(ct.A);
    vCtB = varying(ct.B);
    // (furVertTan: the strand's tangent from normal + aComb × 1.5 − 0.3 y, skinned: here carried to the view through the
    // surface's own map, tslGroom.js strandTangent, its tangential part and its rise off the skin)
    const T = normalize(nrm.add(aComb.xyz.mul(1.5)).add(vec3(0, -0.3, 0)));
    const rise = dot(T, nrm);
    vHT = varying(normalize(T.sub(nrm.mul(rise)).add(1e-5)));
    vPb = varying(pos.add(disp).mul(1000));
    // (a dog's x: its fur's length here, WP-FURCLOSE3: the close rung's short coat, furCloseTsl)
    vE = varying(vec4(kind === 'animal' ? attribute('aFurB', 'vec2') : vec2(gFur, 0), rise, aFurA.y));
    if (kind === 'animal') vFurA = varying(aFurA);
    ct.follow(m);
  }
  // (before skinning and the instance, as begin_vertex)
  const baseSetup = n.setupPosition.bind(n);
  n.setupPosition = (builder) => {
    positionLocal.addAssign(disp);
    return baseSetup(builder);
  };
  // (furGroom.js GROOM_PROJECT: the wind and its motion bend the shells by the square of how far out, after skinning)
  if (merged) n.positionNode = positionLocal.add(flow.mul(aShell.mul(aShell).mul(gFur).mul(1.5)));
  // (WP-COATSHADOW) its shadow as the WebGL path's render/furShadow.js furShellDepth (merged: furGroom.js groomShellDepth).
  // three's WebGPU shadow pass takes no customDepthMaterial and runs only the castShadowPositionNode (else the positionNode),
  // not setupPosition, so every shell was cast at the skin. Here the shells out as above, skinned as an offset, the wind's
  // bend after; in that pass the opacity alone (furShellDepth's dither by how far out). Both where the mesh casts its shells'
  // depth now (render/furShadow.js setFurShadow: the tiers whose cards cast), else the hide's own shape, as on WebGL
  n.castShadowPositionNode = shellCastPosition(disp, merged ? flow.mul(aShell.mul(aShell).mul(gFur).mul(1.5)) : null);
  const P = furProps(kind === 'dog' ? 'fd' : 'fa');
  const vShell = vA.w, vFP = vA.xyz, vFN = vB.xyz, vMark = vB.w;
  const colour = Fn(() => {
    // the part's own values (merged: by vertex where they were uniforms)
    let part, D, uS = null, uAxis = null, uOff = null;
    if (kind === 'dog') {
      part = merged ? floor(vE.w.add(0.5)) : FR('uPart', 'float');
      D = float(K.density);
    } else if (merged) {
      part = floor(vFurA.y.add(0.5));
      uS = vFurA.z;
      D = vFurA.w;
      uAxis = vE.x;
      uOff = vE.y;
    } else {
      part = FR('uPart', 'float');
      uS = FR('uS', 'float');
      D = FR('uDensity', 'float');
      uAxis = FR('uAxis', 'float');
      uOff = FR('uOff', 'float');
    }
    // (strands finer than a pixel: no outer shells, no speckle; the animals': before any discard, the derivatives)
    const fineS = float(0).toVar('tsl_furFine');
    if (kind === 'animal') fineS.assign(smoothstep(0.35, 1.1, length(fwidth(vFP.mul(D)))));
    // the strands: a cell of the surface a strand (merged: circling by the curl, drawn into its lock: groomStrandPoint)
    let gP = vFP;
    if (merged) {
      const g0 = vec3(vFP.x, vFP.y, vFP.z).add(vec3(cos(vShell.mul(9)), 0, sin(vShell.mul(9))).mul(vGroom.w).mul(0.7).div(D));
      const cD = D.mul(CLUMP.cell);
      const gc = floor(g0.mul(cD)).add(0.5).div(cD);
      gP = gc.add(g0.sub(gc).div(max(0.25, float(1).sub(vGroom.z.mul(vShell).mul(CLUMP.pull)))));
    }
    const q = floor(gP.mul(D)).toVar('tsl_furQ');
    const len = fh(q).toVar('tsl_furLen');
    // (WP-HUMANLABFIX: at the close rungs finer, round and tapered strands, q and len the fine cell's; else as they were)
    // (WP-FURCLOSE3: the fur's length here for the short coat: parted its uFur × aFurK, a merged dog's its groomed length, an
    // animal's its part's × its groom)
    const L = !merged ? vB.w : kind === 'dog' ? vE.x : vFurA.x.mul(vGroom.x);
    const FC = furCloseTsl(gP, D, vShell, q, len, L);
    let cut = FC.close.not().and(vShell.greaterThan(0.01).and(len.lessThan(vShell.mul(0.92).add(0.06)).or(vShell.greaterThan(float(1.05).sub(fineS))))).or(FC.cut);
    if (merged) cut = cut.or(vShell.greaterThan(0.01).and(fh(q.add(9.1)).greaterThan(vGroom.y)));
    If(cut, () => Discard());
    const N = normalize(vFN);
    const c = vec3(1).toVar('tsl_furC');
    if (kind === 'dog') {
      const back = FR('uBack', 'color'), body = FR('uBody', 'color'), belly = FR('uBelly', 'color'), mask = FR('uMask', 'color');
      If(part.lessThan(0.5), () => {
        c.assign(mix(mix(belly, body, smoothstep(-0.7, -0.2, N.y)), back, smoothstep(0.25, 0.6, N.y)));
      })
        .ElseIf(part.lessThan(1.5), () => {
          c.assign(mix(body, belly, LEG.pale).mul(LEG.shade));
        })
        .ElseIf(part.lessThan(2.5), () => {
          c.assign(mix(body, back, smoothstep(0.2, 0.7, N.y).mul(0.8)));
        })
        .ElseIf(part.lessThan(3.5), () => {
          c.assign(mix(back, body, 0.35));
        })
        .Else(() => {
          c.assign(mask);
        });
    } else {
      const base = FR('uBase', 'color'), stripe = FR('uStripe', 'color'), belly = FR('uBelly', 'color'), mane = FR('uMane', 'color'), pattern = FR('uPattern', 'float');
      const Pp = vFP.div(uS); // (in the body's own units: the pattern the same on a cat and a tiger)
      const along = select(uAxis.lessThan(0.5), Pp.z, Pp.y).add(uOff);
      const bel = select(part.lessThan(0.5), float(1).sub(smoothstep(-0.6, -0.15, N.y)), select(part.lessThan(1.5), float(0.15), select(part.greaterThan(3.5).and(part.lessThan(4.5)), float(0.85), float(0))));
      c.assign(select(part.greaterThan(4.5).and(part.lessThan(5.5)), mane, base));
      const st = float(0).toVar('tsl_furSt');
      If(pattern.greaterThan(0.5).and(pattern.lessThan(1.5)), () => {
        // a tabby: mackerel stripes across the flanks, rings on the legs and the tail
        const u = along.mul(7).add(vn(Pp.mul(3)).mul(1.3));
        const s0 = smoothstep(0.3, 0.75, sin(u.mul(3.14159)));
        st.assign(select(part.lessThan(0.5), s0.mul(smoothstep(-0.45, 0.0, N.y).mul(0.85).add(smoothstep(0.6, 0.9, N.y).mul(0.15))), s0));
      })
        .ElseIf(pattern.greaterThan(1.5).and(pattern.lessThan(2.5)), () => {
          // a tiger: narrow black stripes, forked and broken, none on the white
          const u = along.mul(9).add(vn(Pp.mul(2.5)).mul(1.7)).add(vn(Pp.mul(9)).mul(0.5));
          const s0 = smoothstep(0.7, 0.86, abs(sin(u.mul(3.14159)))).mul(step(0.3, vn(Pp.mul(vec3(5, 1.5, 5)).add(7))));
          st.assign(select(part.lessThan(0.5), s0.mul(smoothstep(-0.55, -0.15, N.y)), s0));
        })
        .ElseIf(pattern.greaterThan(2.5), () => {
          // a leopard: rosettes (a broken ring round a darker middle), plain spots on the legs and the head
          const d = worley(Pp.mul(select(part.lessThan(0.5), float(9), float(14))));
          const ros = rsmooth(0.34, 0.26, d).sub(rsmooth(0.2, 0.12, d).mul(0.6)).mul(step(0.25, vn(Pp.mul(30))));
          st.assign(select(part.lessThan(0.5), ros, rsmooth(0.3, 0.2, d)));
        });
      const st1 = select(part.greaterThan(4.5), float(0), st);
      c.assign(mix(c, stripe, clamp(st1, 0.0, 1.0)));
      c.assign(mix(c, belly, bel));
      c.assign(select(part.greaterThan(5.5), mane, c));
    }
    // (each strand its own shade; darker at the root; WP-FURCLOSE2: the close rung's own shade and root occlusion)
    c.mulAssign(FC.vary(fh(q.add(3.7))).mul(0.3).add(0.82).mul(vShell.mul(0.45).add(0.65)).mul(FC.ao));
    if (!merged) {
      // (parted: the highlight along the strand too, WP-FURCLOSE2: furLit below, dry)
      P.gloss.assign(1);
      P.wet.assign(0);
      return vec4(c, 1);
    }
    // furGroom.js GROOM_COLOUR: the paint, the map's stain, mud and sand (COAT_COLOUR), the winter coat, the markings
    c.assign(mix(c, vGCol.rgb, vGCol.a));
    const ctS = vCtB.rgb;
    const on = step(0.5, FR('uCtOn', 'vec4').x);
    let cc = mix(c, mix(c.mul(ctS).mul(2.6), ctS, 0.45), clamp(vCtA.w, 0.0, 1.0));
    const ctM = clamp(vCtA.y.mul(1.4), 0.0, 1.0);
    const ctMc = mix(vec3(0.16, 0.11, 0.07), vec3(0.44, 0.36, 0.26).mul(fh(q.add(5.3)).mul(0.3).add(0.8)), clamp(float(1).sub(vCtA.x.mul(2)), 0.0, 1.0));
    cc = mix(cc, ctMc, ctM.mul(select(vCtA.x.lessThan(0.2), step(0.18, fh(q.add(2.1))).mul(0.35).add(0.65), float(1))));
    const ctG = step(float(1).sub(vCtA.z.mul(0.7)), fh(q.mul(1.7).add(11)));
    cc = mix(cc, vec3(0.74, 0.66, 0.5).mul(fh(q.add(4.4)).mul(0.4).add(0.8)), ctG.mul(0.85));
    c.assign(mix(c, cc, on));
    const cw = FR('uCoatWx', 'vec3');
    c.assign(mix(c, vec3(lum(c)).mul(0.92), clamp(cw.z, 0.0, 1.0).mul(0.3)));
    const kindM = FR('uMarkKind', 'float');
    const mk = float(0).toVar('tsl_furMk');
    If(vMark.greaterThan(0.01), () => {
      If(kindM.lessThan(0.5), () => {
        mk.assign(smoothstep(0.58, 0.66, vn(vFP.mul(16))));
      })
        .ElseIf(kindM.lessThan(1.5), () => {
          mk.assign(smoothstep(0.35, 0.6, sin(vFP.z.mul(42).add(vn(vFP.mul(5)).mul(3)))));
        })
        .ElseIf(kindM.lessThan(2.5), () => {
          mk.assign(smoothstep(0.55, 0.8, sin(vFP.z.mul(70).add(vn(vFP.mul(9)).mul(5)))).mul(vn(vFP.mul(30)).mul(0.4).add(0.6)));
        })
        .ElseIf(kindM.lessThan(3.5), () => {
          mk.assign(smoothstep(0.1, 0.5, N.y));
        })
        .Else(() => {
          mk.assign(smoothstep(0.55, 0.9, vShell));
        });
    });
    c.assign(mix(c, FR('uMark', 'color'), clamp(vMark.mul(mk), 0.0, 1.0)));
    // furGroom.js GROOM_LIGHT.colour: FUR_FRAG_COLOUR with this strand's own wet and snow from the map
    const wx = FR('uFurWx', 'vec2');
    const wet = max(clamp(wx.x, 0.0, 1.0), vCtA.x), snow = max(clamp(wx.y, 0.0, 1.0), vCtB.w);
    const fw = furWeather(c, vShell, wet, snow, upOf(), FR('uFurRime', 'float'));
    P.gloss.assign(fw.gloss);
    P.wet.assign(wet);
    return vec4(fw.c, 1);
  })();
  n.colorNode = shadowOr(colour, shellShadow(vShell));
  // (WP-FURCLOSE2: an opaque cut-out on this path: no MSAA, no alpha to coverage)
  cutOut(n);
  // the light: three's own; FUR_FRAG_LIGHT's lobes and backlight along the strand (parted, WP-FURCLOSE2: its tangent the shells'
  // own way, normal drooping, into the view; its lobes fur.json close.kk), merged then the coat's own shade
  if (!merged) return furLit(n, () => normalize(vPT), vShell, P, { KK: FR('uFurKK', 'vec4') });
  return furLit(n, strandTangent(vPb, vHT, vE.z), vShell, P, { KK: FR('uFurKK', 'vec4'), shade: (L) => selfShade(vShell, L) });
}

/* -------------------------------------------------------------- the feather cards -------------------------------------------------------------- */

const TR = FEATHER_TRACE;
const fH1 = (x) => fract(sin(x.mul(127.1).add(0.37)).mul(43758.5453));
/** VERT_DECL featherCamber: its vane arched across (x) and bent down along (y) by its kind. */
const camber = (k) =>
  select(k.greaterThan(5.5), vec2(0, 0), select(k.greaterThan(4.5), vec2(0.2, 0.08), select(k.greaterThan(3.5), vec2(0.08, 0.03), select(k.greaterThan(2.5), vec2(0.14, 0.05), vec2(0.1, 0.05)))));

/**
 * The card's instance matrix as three's instancing reads it (three/src/nodes/accessors/Instance.js): bound per object where
 * its geometry leaves room (a reference attribute), else its own uniform buffer or its own instanced attribute (the
 * build then the object's own). null: not an InstancedMesh.
 */
const MATS = new WeakMap(); // (builder -> its node: one binding a build, read by the varying and the setup alike)
function instanceMatrixOf(builder) {
  if (MATS.has(builder)) return MATS.get(builder);
  const M = instanceMatrixNode(builder);
  MATS.set(builder, M);
  return M;
}
function instanceMatrixNode(builder) {
  const o = builder.object, im = o?.instanceMatrix;
  if (!o?.isInstancedMesh || !im?.isInstancedBufferAttribute) return null;
  const vb = 1 + (o.instanceColor ? 1 : 0) + (builder.needsPreviousData?.() ? 1 : 0);
  if (builder.renderer?.isRenderer === true && Object.keys(o.geometry.attributes).length + vb <= 8) return referenceAttribute('instanceMatrix', 'mat4');
  builder.objectSpecific = true;
  const count = Math.max(im.count, 1);
  if (count * 64 <= builder.getUniformBufferLimit()) return buffer(im.array, 'mat4', count).element(instanceIndex);
  const f = im.usage === THREE.DynamicDrawUsage ? instancedDynamicBufferAttribute : instancedBufferAttribute;
  return mat4(...[0, 4, 8, 12].map((k) => f(new THREE.InterleavedBufferAttribute(im, 4, k))));
}

/**
 * featherCut (FRAG_DECL) at the fragment: the feather's outline by its kind, its barbs, the edge frayed, the wet clumps, the
 * splits and gaps, a shell's strands. → { cut (bool: not feather), an, tf, dk, hw }, no branches (the derivatives in
 * uniform control flow).
 */
function featherCut(F) {
  const { kind, s, a, sd, wet, vWr } = F;
  const ruf = clamp(F.state.y, 0.0, 1.5), det = F.state.z, split = F.state.w, shell = F.more.w;
  const isDown = kind.greaterThan(5.5);
  // the down: loose barbs from its root, no barbules to hook them, curling
  const pd = vec2(a, s.mul(1.15).add(0.05));
  const r = length(pd);
  const th = atan(pd.x, pd.y).add(r.mul(0.35).mul(sin(r.mul(11).add(sd.mul(31)))));
  const qd = th.mul(11 / 3.14159).add(sd.mul(7));
  const lnD = fH1(floor(qd).add(sd.mul(13))).mul(0.38).add(0.62);
  const tfD = fract(qd), anD = r.div(lnD);
  const cutD = r.greaterThan(lnD).or(abs(tfD.sub(0.5)).greaterThan(mix(0.25, 0.07, clamp(anD, 0.0, 1.0)).add(float(1).sub(det).mul(0.22))));
  // the vane's half width by its kind
  const cap = (x0, w) => sqrt(max(0.0, float(1).sub(max(0.0, s.sub(x0)).div(w).mul(max(0.0, s.sub(x0)).div(w)))));
  const hwC = smoothstep(0.0, 0.5, s).mul(cap(0.62, 0.38));
  const hwT = select(s.lessThan(0.04), float(0.07), select(a.lessThan(0), float(0.78), float(1)).mul(smoothstep(0.0, 0.08, s)).mul(cap(0.8, 0.2)));
  const hwV = smoothstep(0.0, 0.3, s).mul(cap(0.55, 0.45));
  const nt = F.misc.x;
  const lead = select(a.lessThan(0), float(0.6).sub(nt.mul(0.2)).mul(float(1).sub(nt.mul(0.5).mul(smoothstep(0.4, 0.48, s)))), float(1).sub(nt.mul(0.38).mul(smoothstep(0.5, 0.6, s))));
  const hwF = select(s.lessThan(0.05), float(0.07), lead.mul(smoothstep(0.0, 0.1, s)).mul(cap(0.78, 0.22)));
  const hw = select(kind.greaterThan(4.5), hwC, select(kind.greaterThan(3.5), hwT, select(kind.greaterThan(2.5), hwV, hwF)));
  const aa = abs(a);
  const an = aa.div(max(hw, 0.02));
  const nb = select(kind.lessThan(2.5), float(90), select(kind.lessThan(3.5), float(46), select(kind.lessThan(4.5), float(80), float(30))));
  const t = nb.mul(s.sub(aa.mul(0.55).mul(vWr).mul(an.mul(0.4).add(1))));
  const id = floor(t), tf = fract(t);
  const side = select(a.lessThan(0), float(1), float(0));
  // (assigned where worked out: its derivative in uniform control flow, not first inside a select's branch)
  const dk = float(0).toVar('tsl_fcDk');
  dk.assign(det.mul(float(1).sub(smoothstep(0.35, 0.8, fwidth(t)))));
  // each barb ends at its own length: the edge frayed close up
  const cut1 = aa.greaterThan(hw.mul(float(1).sub(dk.mul(0.08).mul(fH1(id.mul(1.37).add(side.mul(91)).add(sd.mul(53)))))));
  // wet: the barbs stuck in clumps, the vane open between them
  const nc = select(kind.lessThan(2.5), float(8), select(kind.lessThan(4.5), float(6), float(4)));
  const cut2 = wet.greaterThan(0.05).and(an.greaterThan(0.15)).and(fract(s.mul(nc).sub(an.mul(0.9)).add(sd.mul(3))).greaterThan(float(1).sub(wet.mul(0.45).mul(smoothstep(0.15, 0.7, an)))));
  const bd = abs(tf.sub(0.5)).mul(2);
  const sp = fH1(id.mul(3.1).add(side.mul(17)).add(sd.mul(71)));
  const open = select(sp.lessThan(ruf.mul(ruf).mul(0.22).add(0.03).add(split.mul(0.45))), smoothstep(fH1(id.add(sd.mul(5))).mul(0.6).add(0.2), 1.0, an), float(0));
  const loose = select(kind.greaterThan(4.5), rsmooth(0.34, 0.1, s), rsmooth(0.14, 0.03, s).mul(0.7));
  let gap = max(max(smoothstep(0.88, 1.0, an).mul(0.5), open.mul(0.7)), loose.mul(0.6).mul(smoothstep(0.15, 0.6, an)));
  gap = max(gap, wet.mul(0.3).mul(smoothstep(0.3, 0.9, an)));
  const isShell = shell.greaterThan(0.0);
  gap = select(isShell, max(gap, shell.mul(0.3).add(0.5)), gap);
  const cut3 = isShell.and(fH1(id.mul(7.7).add(floor(s.mul(9)).mul(3.3)).add(sd.mul(11)).add(shell.mul(5))).lessThan(shell.mul(0.4).add(0.35)));
  const cut4 = bd.greaterThan(float(1).sub(gap.mul(dk)));
  const cutB = select(dk.greaterThan(0.01), cut3.or(cut4), isShell);
  const cutV = cut1.or(cut2).or(cutB);
  return {
    cut: isDown.and(cutD).or(isDown.not().and(cutV)),
    an: select(isDown, anD, an),
    tf: select(isDown, tfD, tf),
    dk: select(isDown, det, dk),
    hw: select(isDown, float(1), hw),
  };
}

/** render/feathers.js cardMaterial's patch ('feathers:card') on n; surface(s): the library's MAT_FRAG over the card's colour. */
export function featherCardNode(m, n, surface = (s) => s) {
  const time = FUn(n, 'uTime', 'float'), tilt = FU('uFeatherTilt', 'float'), AO = FU('uFeatherAO', 'vec4'), IRI = FU('uFeatherIri', 'vec4');
  const aTop = attribute('aTop', 'vec4'), aUnder = attribute('aUnder', 'vec4'), aTip = attribute('aTip', 'vec4'), aMisc = attribute('aMisc', 'vec4');
  const aState = attribute('aState', 'vec4'), aMore = attribute('aMore', 'vec4'), aTrace = attribute('aTrace', 'vec4');
  const uvA = uv();
  const vTop = varying(aTop), vUnder = varying(aUnder), vTip = varying(aTip), vMisc = varying(aMisc), vState = varying(aState), vMore = varying(aMore);
  // (the stain unpacked: render/feathers.js packStain, its colour's channels √ in 5 bits, its amount in 8)
  const tA = mod(aTrace.w, 256.0), tC = floor(aTrace.w.sub(tA).div(256).add(0.5));
  const vTrace = varying(vec4(aTrace.xyz, tA.div(255)));
  // (the card's width over its length, from its matrix (VERT_BEGIN's vWr), with its uv and the stain's packed colour in one
  // varying: WebGPU's inter-stage variables are 16, this draw's 14; the shadow pass's build reads it too)
  const wrOf = (M) => (M ? length(M.mul(vec4(1, 0, 0, 0)).xyz).div(max(1e-6, length(M.mul(vec4(0, 1, 0, 0)).xyz))) : float(1));
  const vCuW = varying(Fn((builder) => vec4(uvA, tC, wrOf(instanceMatrixOf(builder))))());
  const vCu = vCuW.xy, vWr = vCuW.w;
  // (the stain's colour unpacked at the fragment: its channels √ in 5 bits; the packed value whole, per card)
  const sC = floor(vCuW.z.add(0.5));
  const sQ = vec3(floor(sC.div(1024)), floor(mod(sC, 1024.0).div(32)), mod(sC, 32.0)).div(31);
  const vStain = sQ.mul(sQ);
  // VERT_BEGIN and VERT_NORMAL before the card's matrix: the arch and the bend, the lift and flutter, wet narrower and
  // drooping; the arched vane's normal, tilted its own way by its seed. Then the matrix (as three's instancing).
  // (the vane's place before its matrix: VERT_BEGIN, the colour pass's and the shadow's alike)
  const vaneAt = (wr) => {
    const p = positionGeometry;
    const fk = floor(aTop.w.add(0.5));
    const cb = camber(fk);
    const s = uvA.y, sd = aMisc.w, wet = aState.x, ruf = aState.y;
    const fl = sin(time.mul(sd.mul(5).add(6)).add(sd.mul(40)).add(s.mul(3))).mul(0.6).add(sin(time.mul(13).add(sd.mul(17))).mul(0.4));
    const y = p.y
      .add(cb.x.mul(wr).mul(float(1).sub(p.x.mul(p.x).mul(4))).mul(float(1).sub(wet.mul(0.5))))
      .sub(cb.y.mul(s).mul(s))
      .add(s.mul(s).mul(ruf.mul(fl.mul(0.18).add(0.12)).sub(wet.mul(0.05))));
    const x = p.x.mul(float(1).sub(wet.mul(0.3).mul(s))).add(s.mul(s).mul(ruf).mul(0.08).mul(fl));
    return { at: vec3(x, y, p.z), cb, sd };
  };
  const baseSetup = n.setupPosition.bind(n);
  n.setupPosition = (builder) => {
    const M = instanceMatrixOf(builder);
    const wr = wrOf(M);
    const p = positionGeometry;
    const { at, cb, sd } = vaneAt(wr);
    positionLocal.assign(at);
    const n0 = normalize(vec3(cb.x.mul(8).mul(wr).mul(p.x), 1.0, cb.y.mul(2).mul(p.z)));
    normalLocal.assign(normalize(n0.add(vec3(fract(sd.mul(53.17)).mul(2).sub(1), 0, fract(sd.mul(97.31)).mul(2).sub(1)).mul(tilt))));
    if (!M) return baseSetup(builder);
    positionLocal.assign(M.mul(vec4(positionLocal, 1)).xyz);
    normalLocal.assign(transformNormal(normalLocal, M));
    return positionLocal;
  };
  // (WP-COATSHADOW) its shadow as the WebGL path's 'feathers:depth' (render/feathers.js cardDepthMaterial: VERT_BEGIN, then the
  // card's matrix): three's WebGPU shadow pass runs only this, not setupPosition above, so each feather was cast flat, unbent
  // (three's instancing there; here its place whole, as the colour pass's, over it)
  n.castShadowPositionNode = Fn((builder) => {
    const M = instanceMatrixOf(builder);
    const { at } = vaneAt(wrOf(M));
    return M ? M.mul(vec4(at, 1)).xyz : at;
  })();
  // what the colour's function hands the light
  const P = furProps('fc');
  const pTrans = property('float', 'tsl_fcTrans'), pIri = property('float', 'tsl_fcIri'), pRim = property('float', 'tsl_fcRim');
  const pFilm = property('vec3', 'tsl_fcFilm'), pKK = property('vec4', 'tsl_fcKK'), pTan = property('vec3', 'tsl_fcTan'), pOut = property('float', 'tsl_fcOut');
  const pRough = property('float', 'tsl_fcRough'), pMetal = property('float', 'tsl_fcMetal');
  // (WP-COATSHADOW) in the shadow pass 'feathers:depth''s fragment: a shell's card none, the feather's cut-out (featherCut, no
  // uniforms read), not the colour pass's colours and light
  const shadowCut = Fn(() => {
    const kind = floor(vTop.w.add(0.5));
    const fc = featherCut({ kind, s: vCu.y, a: vCu.x.mul(2).sub(1), sd: vMisc.w, wet: vState.x, vWr, state: vState, more: vMore, misc: vMisc });
    If(vMore.w.greaterThan(0.0).or(fc.cut), () => Discard());
    return vec4(0, 0, 0, 1);
  })();
  const colour = Fn(() => {
    // (the card's own axes in the view, from the derivatives before any discard: VERT_AXES's vFAx, vFAl, as the
    // gradients of its uv across the surface, the geometry's normal unflipped)
    const Ng = normalize(normalViewGeometry);
    const dp1 = dFdx(positionView), dp2 = dFdy(positionView);
    const du1 = dFdx(vCu.x), du2 = dFdy(vCu.x), dv1 = dFdx(vCu.y), dv2 = dFdy(vCu.y);
    // (assigned here, at the top: a select is a branch in WGSL, and a derivative first worked out inside one is out of
    // uniform control flow)
    const ax = vec3(1, 0, 0).toVar('tsl_fcAx'), al = vec3(0, 0, -1).toVar('tsl_fcAl');
    ax.assign(normalize(cross(dp2, Ng).mul(du1).add(cross(Ng, dp1).mul(du2)).add(vec3(1e-7))));
    al.assign(normalize(cross(dp2, Ng).mul(dv1).add(cross(Ng, dp1).mul(dv2)).add(vec3(1e-7))));
    const kind = floor(vTop.w.add(0.5));
    const s = vCu.y, a = vCu.x.mul(2).sub(1), sd = vMisc.w, wet = vState.x;
    const fc = featherCut({ kind, s, a, sd, wet, vWr, state: vState, more: vMore, misc: vMisc });
    If(fc.cut, () => Discard());
    const { an, tf, dk } = fc;
    let c = select(frontFacing, vTop.rgb, vUnder.rgb);
    // bars across it (an owl's, a buzzard's, the barred tail)
    c = mix(c, c.mul(0.42), step(0.62, fract(s.mul(vUnder.w).add(0.2))).mul(0.8).mul(step(0.12, s)).mul(step(0.5, vUnder.w)));
    const mode = floor(vTip.w.div(2).add(0.001));
    const gloss = fract(vTip.w.div(2)).mul(2);
    // its tip: darker, a pale fringe round its edge, or a pale spot near the tip
    const tipAt = vMisc.y;
    c = mix(c, vTip.rgb, smoothstep(tipAt, min(1.0, tipAt.add(0.08)), s).mul(select(mode.greaterThan(1.5), float(0), float(1))));
    const fringe = mode.greaterThan(0.5).and(mode.lessThan(1.5));
    c = mix(c, vec3(dot(c, vec3(0.3)).mul(1.6).add(0.04)), select(fringe, smoothstep(0.75, 0.97, an).mul(smoothstep(0.2, 0.5, s)).mul(0.35), float(0)));
    c = mix(c, vTip.rgb, select(mode.greaterThan(1.5), rsmooth(0.22, 0.12, length(vec2(an.mul(0.6), s.sub(0.8)))), float(0)));
    // the rachis: paler, stout on a flight feather and narrowing to the tip, fine on a body feather
    const rw = select(kind.lessThan(4.5), float(0.07), float(0.04)).mul(float(1).sub(s.mul(0.7)));
    const shaft = select(kind.greaterThan(5.5), float(0), rsmooth(rw, rw.mul(0.4), abs(a)).mul(step(0.02, s)));
    c = mix(c, c.mul(1.3).add(0.03), shaft.mul(select(kind.lessThan(4.5), float(0.45), float(0.2))));
    // a contour feather's downy root, greyer
    c = mix(c, vec3(0.5, 0.48, 0.45).mul(0.5).add(c.mul(0.5)), select(kind.greaterThan(4.5).and(kind.lessThan(5.5)), rsmooth(0.35, 0.0, s).mul(0.6), float(0)));
    // the barbs: far, faint streaks; close, each a strand rounded across, the vane darker between them
    const bq = abs(tf.sub(0.5)).mul(2);
    const prof = float(1).sub(bq.mul(bq));
    c = c.mul(mix(smoothstep(0.0, 0.35, tf).mul(0.1).add(0.9), prof.mul(0.3).add(0.76), dk));
    // (its coat's map there, FEAT-197, rules coats.json feathers.trace: the stain in its colour, mud, sand's grains)
    const vS = vStain;
    c = mix(c, mix(c.mul(vS).mul(TR.stainMul), vS, TR.stainCover), clamp(vTrace.w, 0.0, 1.0));
    const tPatch = fH1(sd.mul(91).add(floor(s.mul(9)).mul(7)).add(floor(vCu.x.mul(4)).mul(3)));
    const tMc = mix(vec3(...TR.mudWet), vec3(...TR.mudDry).mul(tPatch.mul(0.3).add(0.8)), clamp(float(1).sub(wet.mul(2)), 0.0, 1.0));
    c = mix(c, tMc, clamp(vTrace.x.mul(TR.mudK), 0.0, 1.0).mul(select(wet.lessThan(TR.flakeWet), step(0.18, tPatch).mul(1 - TR.flakeKeep).add(TR.flakeKeep), float(1))));
    const tGrain = fH1(sd.mul(53).add(floor(s.mul(40)).mul(13)).add(floor(vCu.x.mul(16)).mul(5)));
    c = mix(c, vec3(...TR.sand).mul(tGrain.mul(0.4).add(0.8)), select(vTrace.y.greaterThan(0), step(float(1).sub(vTrace.y.mul(TR.sandK)), tGrain).mul(TR.sandCover), float(0)));
    // (under the feathers over it: its ambient by its depth, the contact shade at its root, scalloped)
    const occA = fract(vMore.z), cov = floor(vMore.z.add(0.001)).div(100);
    const cline = cov.mul(AO.z.add(AO.w.mul(a).mul(a)));
    const cshade = select(cov.greaterThan(0), AO.x.mul(float(1).sub(smoothstep(cline.sub(AO.y), cline.add(AO.y.mul(0.5)), s))), float(0));
    c = c.mul(float(1).sub(occA)).mul(float(1).sub(cshade));
    // light through it (thin vanes glow against the sun; dark ones far less; the shaft none)
    pTrans.assign(vMore.y.mul(float(1).sub(shaft.mul(0.85))).mul(smoothstep(0.015, 0.25, lum(c)).mul(0.8).add(0.2)).mul(float(1).sub(wet.mul(0.5))));
    // structural colour: a thin film's by the angle it is seen at
    const ct = abs(dot(Ng, positionViewDirection));
    const film = cos(vec3(0.0, 0.33, 0.67).add(ct.mul(1.4)).add(floor(vMisc.z).div(16)).mul(6.2832)).mul(0.5).add(0.5);
    pFilm.assign(film);
    const iri = fract(vMisc.z).mul(float(1).sub(shaft)).mul(float(1).sub(wet.mul(0.5)));
    pIri.assign(iri);
    c = mix(c, c.mul(0.65).add(film.mul(0.04)), iri.mul(IRI.w));
    pRim.assign(vMore.x);
    // the barb's way (the highlight's), along the rachis on it, a down's strand radial
    const bt = normalize(mix(normalize(ax.mul(select(a.add(1e-4).lessThan(0), float(-1), float(1))).add(al.mul(1.1).mul(an.mul(0.4).add(1)))), al, shaft));
    pTan.assign(select(kind.greaterThan(5.5), normalize(ax.mul(a).add(al.mul(s.add(0.05)))), bt));
    pKK.assign(vec4(70.0, gloss.mul(0.12).add(0.06).add(iri.mul(0.12)), 0.1, 0.3));
    const furOut = float(1).sub(shaft.mul(0.5));
    pOut.assign(furOut);
    // furShade.js FUR_FRAG_COLOUR: its wet, its map's snow (no frost on the vanes: uFurRime 0)
    const w = clamp(wet, 0.0, 1.0);
    const fw = furWeather(c, furOut, w, clamp(vTrace.z, 0.0, 1.0), upOf(), float(0));
    P.gloss.assign(fw.gloss);
    P.wet.assign(w);
    // the roughness (roughnessmap_fragment's line), then the library's MAT_FRAG (render/materials.js) over the card
    const sf = surface({ color: fw.c, rough: mix(float(0.78).sub(gloss.mul(0.4)), 0.28, wet), metal: materialMetalness });
    pRough.assign(sf.rough);
    pMetal.assign(sf.metal);
    return vec4(sf.color, 1);
  })();
  n.colorNode = shadowOr(colour, shadowCut);
  n.roughnessNode = pRough;
  n.metalnessNode = pMetal;
  // FUR_FRAG_LIGHT then FRAG_LIGHT: the lobes along the barbs, light through the vane and the film's shine for each
  // directional light; the film's sheen in the sky's light, a small bird's rim
  return furLit(n, () => pTan, pOut, P, {
    KK: pKK,
    light: (d) => {
      const { lightDirection: L, lightColor: Lc, reflectedLight } = d;
      const V = positionViewDirection, N = surfaceNormalView();
      const dc = diffuseColor.rgb;
      const tc = dc.mul(dc.mul(1.6).add(0.55));
      const back = clamp(dot(N, L).negate(), 0.0, 1.0);
      const fwd = pow(max(clamp(dot(L.negate(), V), 0.0, 1.0), 1e-6), 3.0);
      reflectedLight.directDiffuse.addAssign(Lc.mul(tc).mul(pTrans).mul(back.mul(0.75).add(fwd.mul(1.2).mul(back.mul(0.7).add(0.3)))));
      const Hh = normalize(L.add(V));
      const nh = clamp(dot(N, Hh), 0.0, 1.0);
      const on = step(0.01, pIri);
      reflectedLight.directSpecular.addAssign(Lc.mul(pFilm).mul(pIri).mul(IRI.x.mul(pow(max(nh, 1e-6), 6.0)).add(IRI.y)).mul(clamp(dot(N, L), 0.0, 1.0)).mul(on));
    },
    indirect: (C) => {
      const N = surfaceNormalView();
      if (C.irradiance) C.reflectedLight.indirectSpecular.addAssign(C.irradiance.mul(1 / Math.PI).mul(pFilm).mul(pIri).mul(IRI.z).mul(step(0.01, pIri)));
      const rim = pow(max(float(1).sub(abs(dot(N, positionViewDirection))), 1e-6), 3.0);
      C.reflectedLight.indirectDiffuse.addAssign(pRim.mul(rim).mul(diffuseColor.rgb).mul(1.5));
    },
  });
}

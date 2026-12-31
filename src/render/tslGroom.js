import * as THREE from 'three';
import {
  Fn, float, vec2, vec3, vec4, attribute, varying, property, If, Discard, materialReference, texture, instanceIndex, positionLocal, positionView,
  positionViewDirection, positionGeometry, normalGeometry, cameraWorldMatrix, screenCoordinate, diffuseColor, mix, smoothstep, clamp, floor, fract,
  dot, normalize, abs, max, min, pow, sin, sqrt, exp2, log2, ceil, atan, step, select, dFdx, dFdy, fwidth, length, cross, uniform, mod,
} from 'three/tsl';
import FUR_RULES from '../files/rules/fur.json' with { type: 'json' };
import CLOTH_KINDS from '../files/rules/clothKinds.json' with { type: 'json' };
import { TR_CHART } from '../sim/traceMap.js';
import { TR_BLANK } from '../operator/traceFig.js';
import { litWith, surfaceNormalView, shadowOr, shellShadow, shellCastPosition, shellCastOn } from './tslLook.js';
import { causticDirect } from './tslCaustics.js';

/**
 * The groom's shells and its older lock cards on the WebGPU path (WP-GPUSHELLS, FEAT-368; docs/engine/rendering/renderer-core.md
 * "The groom's shells and lock cards on WebGPU"; gpuPath.json `ported` 'hairGroom:409' tsl:shells, 'hairGroom:485' tsl:locks).
 * Each mirrors its GLSL patch in operator/hairGroom.js and reads the same uniforms (material.userData.hair: uFlow, uTime,
 * uShells or uCardW and uStrands, furShade.js furUniforms' uFurWx, uFurRime, uFurKK, traceFig.js's uTr and uTrOn), so the
 * code that drives them (HairRig.update, the weather, traceFig.js bind) is the same on both paths:
 *
 *   groomShellNode(m, n)   the shells: each instance one layer out along the strand (hs = (instance + 1) / uShells), wet and
 *                          frizz from the trace map lengthening, lifting and dropping it, the wind's bend; the strands cut out
 *                          of each layer (cells across the comb, clumped into locks, waved by the curl, each its own length),
 *                          the colour root to tip, the pattern's spots, the stains, mud and sand
 *   groomLockNode(m, n)    the lock cards: the card's width before skinning (narrower wet, wider frizzed), the bend and the
 *                          flutter; its strands across it, each its own length, thinning to the tip
 *   traceHair(out)         TRACE_HAIR (the trace map's hair layer at the vertex, its region 0, the head): { wet, S, sd, xs, frz }
 *   pileCast(n)            (WP-PILELOOK) a garment's pile (its shell material's userData.pileShadow: operator/clothPile.js)
 *                          given its shadow as the WebGL path's operator/clothPile.js pileDepth; the hair's shells none
 *
 * Both: furShade.js FUR_FRAG_COLOUR (wet darker and glossier, snow, rime) and TRACE_HAIR_AFTER (the map's snow, frizz), then
 * three's light with FUR_FRAG_LIGHT's two Kajiya-Kay lobes and the backlight added for each directional light, the strand's
 * tangent the view's (worked out from the surface's derivatives: the skinned one), the probes and caustics as on every lit
 * material. The edge: no MSAA on this path, so no alpha to coverage: the strand's cover against a still dither, as the hair
 * cards' port (tslLook.js hairCardNode).
 */

const H = (k, t) => materialReference(`userData.hair.${k}.value`, t);
// (shared with the creatures' fur shells and the feathers' cards, render/tslFur.js, WP-WGPU3A)
export const hh = (p) => fract(sin(dot(p, vec2(127.1, 311.7))).mul(43758.5453));
export const ign = (p) => fract(fract(dot(p, vec2(0.06711056, 0.00583715))).mul(52.9829189));
export const p22 = (c) => pow(max(c, vec3(0)), vec3(2.2));
const FUR_WET = FUR_RULES.wet;

/* ------------------------------------------------------------- the trace map ------------------------------------------------------------- */

/** traceFig.js TRACE_GLSL's chart for region 0 (the head: the only region the hair reads), the same numbers. */
export const TRACE_HEAD = (() => {
  const C = TR_CHART[0];
  return { a: C.a, d: C.d, F: C.F, S: C.S, tile: C.tile, L: +C.L.toFixed(5), span: +C.span.toFixed(2) };
})();
/**
 * The map as the vertex stage reads it, following its holder (traceFig.js bind swaps uTr's value when a figure gets his map).
 * Built on a clear texel filtered linearly, not TR_BLANK (nearest): three builds a nearest texture as a plain load with no
 * sampler, and the figure's map (linear, as WebGL samples it) would be read through that program unfiltered.
 */
const TR_CLEAR = (() => {
  const t = new THREE.DataTexture(new Uint8Array([0, 0, 0, 0]), 1, 1);
  t.magFilter = t.minFilter = THREE.LinearFilter;
  t.generateMipmaps = false;
  t.needsUpdate = true;
  return t;
})();
const trMap = (holder) => (holder.value && holder.value !== TR_BLANK ? holder.value : TR_CLEAR);
/** A level-0 tap of a figure's trace map that follows its holder (shared with the garments' and the figure's weather: render/tslWeather.js). */
export function traceTap(holder, uv) {
  const t = texture(trMap(holder), uv, float(0));
  t.setUpdateMatrix?.(false);
  t.onRenderUpdate(() => {
    const v = trMap(holder);
    if (t.value !== v) t.value = v;
  });
  return t;
}
const trN = (p) => {
  const i = floor(p), f0 = fract(p);
  const f = f0.mul(f0).mul(f0.mul(-2).add(3));
  return mix(mix(hh(i), hh(i.add(vec2(1, 0))), f.x), mix(hh(i.add(vec2(0, 1))), hh(i.add(1)), f.x), f.y);
};
/** TRACE_GLSL trUV(p, 0): a bind-pose point's place in the head's tile of the map (the seam broken by the noise). */
export function trUV0(p, on) {
  const C = TRACE_HEAD;
  const q = p.sub(vec3(...C.a));
  const n = vec2(C.tile[2], C.tile[3]).mul(on.y);
  const v0 = dot(q, vec3(...C.d)).div(C.L);
  const u0 = atan(dot(q, vec3(...C.S)), dot(q, vec3(...C.F))).div(6.2831853 * C.span).add(0.5);
  const tx = vec2(u0, v0).mul(n).mul(1.7);
  const u1 = u0.add(trN(tx).sub(0.5).mul(1.3).div(n.x));
  const v1 = v0.add(trN(tx.add(17.3)).sub(0.5).mul(1.3).div(n.y));
  const u = clamp(u1, float(0.5).div(n.x), float(1).sub(float(0.5).div(n.x)));
  const v = clamp(v1, float(0.5).div(n.y), float(1).sub(float(0.5).div(n.y)));
  return vec2(C.tile[0], C.tile[1]).add(vec2(u, v).mul(vec2(C.tile[2], C.tile[3])));
}
/**
 * hairGroom.js TRACE_HAIR at the vertex (out: how far out along the strand, 0..1): the map's hair layer (2) and the skin's
 * under it (0), wet dried from the roots, the stain or mud, sand, and the extras (snow lying, frizz). The map's texture
 * follows its holder (traceFig.js bind swaps uTr's value when a figure gets his map). → { wet, S, sd, xs, frz }
 */
export function traceHair(U, out) {
  const on = H('uTrOn', 'vec4');
  const tuv = trUV0(positionGeometry, on);
  const tap = (uv) => traceTap(U.uTr, uv);
  const A = (l) => tap(vec2(tuv.x.mul(0.5), tuv.y.add(l).mul(0.2)));
  const B = (l) => tap(vec2(tuv.x.mul(0.5).add(0.5), tuv.y.add(l).mul(0.2)));
  const ta = A(2), ts = A(0);
  const tx = tap(vec2(tuv.x.mul(0.5), tuv.y.add(4).mul(0.2)));
  const ax = max(ta.x, ts.x.mul(0.9)), ay = max(ta.y, ts.y.mul(0.7));
  const swap = ts.w.mul(0.9).greaterThan(ta.w);
  const aw = select(swap, ts.w.mul(0.9), ta.w);
  const tb = select(swap, B(0), B(2));
  const k = step(0.5, on.x);
  const wet = clamp(ax.mul(1.6).sub(float(1).sub(out).mul(float(1).sub(ax)).mul(1.4)).add(ay.mul(0.4)), 0.0, 1.0).mul(k);
  const sc = p22(tb.rgb.mul(tb.rgb)).mul(mix(1.0, 0.55, tb.w));
  const S = select(ay.greaterThan(aw), vec4(0.16, 0.11, 0.07, ay), vec4(sc, aw)).mul(k);
  const sd = ta.z.mul(k);
  const xs = tx.xy.mul(k);
  return { wet, S, sd, xs, frz: xs.y.mul(float(1).sub(wet)) };
}

/* -------------------------------------------------------------- the shading -------------------------------------------------------------- */

/**
 * furShade.js FUR_FRAG_COLOUR on a colour c0 (furOut how far out; wet and snow 0..1, the strand's own already taken; up the
 * world normal's y; rime the frost): wet darker, snow on the strands facing up, rime on the tips. → { c, gloss } (the
 * wet highlight's gloss, capped: fur.json wet). Shared by the groom, the creatures' fur and the feathers (tslFur.js).
 */
export function furWeather(c0, furOut, wet, snow, up, rime) {
  let c = c0.mul(float(1).sub(wet.mul(0.45)));
  const sn = snow.mul(smoothstep(0.15, 0.6, up)).mul(smoothstep(0.2, 0.9, furOut.add(0.25)));
  c = mix(c, vec3(0.9, 0.92, 0.95), sn);
  const rm = clamp(rime, 0.0, 1.0).mul(smoothstep(0.35, 1.0, furOut));
  c = mix(c, vec3(0.84, 0.88, 0.93), rm.mul(0.85));
  const gloss = min(wet.mul(FUR_WET.gain).add(1), float(FUR_WET.max)).mul(float(1).sub(sn.mul(0.8))).mul(float(1).sub(rm.mul(0.6)));
  return { c, gloss };
}

/**
 * FUR_FRAG_COLOUR and TRACE_HAIR_AFTER on the strand's colour c (furOut how far out, tr the trace varyings): wet darker, the
 * gloss (capped: fur.json wet), snow on the strands facing up, rime on the tips, the map's snow and frizz. The gloss and the
 * wet go into the properties the light reads. → the colour.
 */
function furColour(c0, furOut, tr, P) {
  const wx = H('uFurWx', 'vec2'), rime = H('uFurRime', 'float');
  const up = normalize(cameraWorldMatrix.mul(vec4(surfaceNormalView(), 0)).xyz).y;
  const wet = max(clamp(wx.x, 0.0, 1.0), tr.W.x), snow = clamp(wx.y, 0.0, 1.0);
  const fw = furWeather(c0, furOut, wet, snow, up, rime);
  let c = fw.c;
  // (TRACE_HAIR_AFTER: the map's snow where it fell, the frizz duller and a little lighter)
  const sn2 = tr.X.x.mul(smoothstep(0.1, 0.55, up)).mul(smoothstep(0.2, 0.9, furOut.add(0.3)));
  c = mix(c, vec3(0.9, 0.92, 0.95), sn2);
  const fz = tr.X.y.mul(float(1).sub(tr.W.x));
  c = c.mul(fz.mul(0.1).add(1));
  P.gloss.assign(fw.gloss.mul(float(1).sub(sn2.mul(0.8))).mul(float(1).sub(fz.mul(0.55))));
  P.wet.assign(wet);
  return c;
}
/** The stains, mud and sand of the map on a strand's colour (both patches' lines; mud: the strand's hash under the sand's share). */
const traced = (c, tr, h) => select(h.lessThan(tr.W.y.mul(0.5)), vec3(0.5, 0.42, 0.28), mix(c, tr.S.rgb.mul(0.7).add(c.mul(0.45)), clamp(tr.S.w.mul(1.2), 0.0, 1.0)));

/**
 * FUR_FRAG_LIGHT on n: three's own light, and for each directional light the two lobes along the strand (the first shifted
 * to the tip, sharper wet; the second to the root, tinted) and the backlight through the strands, stronger at the tips; the
 * probes and the caustics as on every lit material. tangent() the strand's in view space, furOut how far out. o (the
 * creatures' fur and the feathers, tslFur.js): KK the lobes' vec4 (default the material's uFurKK), light(d) more light of
 * this directional light's (the feathers' vane), shade(L) a factor on what this light adds to the diffuse (furShade.js
 * furSelfShadow: the coat's own shade, by the light's own direction), indirect(context) after three's indirect light.
 */
export function furLit(n, tangent, furOut, P, o = {}) {
  const KK = o.KK ?? H('uFurKK', 'vec4');
  litWith(n, {
    probe: true,
    direct: (d, b, base) => {
      const { lightDirection: L, lightColor: Lc, reflectedLight } = d;
      let dd0 = null;
      if (o.shade) (dd0 = vec3(0).toVar()), dd0.assign(reflectedLight.directDiffuse);
      const V = positionViewDirection, N = surfaceNormalView(), Tn = tangent();
      const Hh = normalize(L.add(V));
      const nl = clamp(dot(N, L).mul(0.5).add(0.5), 0.0, 1.0);
      const t1 = dot(normalize(Tn.add(N.mul(0.08))), Hh), t2 = dot(normalize(Tn.sub(N.mul(0.12))), Hh);
      const s1 = pow(max(sqrt(max(0.0, float(1).sub(t1.mul(t1)))), 1e-6), KK.x.mul(P.wet.add(1)));
      const s2 = pow(max(sqrt(max(0.0, float(1).sub(t2.mul(t2)))), 1e-6), KK.x.mul(0.35));
      const dc = diffuseColor.rgb;
      const spec = Lc.mul(nl).mul(vec3(s1.mul(KK.y).mul(P.gloss)).add(dc.mul(s2.mul(KK.z))));
      reflectedLight.directSpecular.addAssign(spec.mul(furOut.mul(0.65).add(0.35)));
      const bs = pow(max(clamp(dot(L.negate(), V), 0.0, 1.0), 1e-6), 4.0).mul(KK.w).mul(furOut.mul(0.75).add(0.25));
      reflectedLight.directDiffuse.addAssign(Lc.mul(dc).mul(bs));
      o.light?.(d);
      const out = causticDirect(d, b, base);
      if (dd0) reflectedLight.directDiffuse.assign(dd0.add(reflectedLight.directDiffuse.sub(dd0).mul(o.shade(L))));
      return out;
    },
  });
  if (o.indirect) {
    const base = n.setupLightingModel.bind(n);
    n.setupLightingModel = (builder) => {
      const lm = base(builder);
      if (!lm) return lm;
      const ind = lm.indirect.bind(lm);
      lm.indirect = (b) => {
        const r = ind(b);
        o.indirect(b.context);
        return r;
      };
      return lm;
    };
  }
  return n;
}
/** The properties the colour's function sets for the light: the gloss and the wet. */
export const furProps = (pre) => ({ gloss: property('float', `tsl_${pre}Gloss`), wet: property('float', `tsl_${pre}Wet`) });
/** No MSAA on this path: no alpha to coverage, an opaque cut-out (the edge by the dither). */
export function cutOut(n) {
  n.alphaToCoverage = false;
  n.transparent = false;
  return n;
}

/* --------------------------------------------------------------- the shells --------------------------------------------------------------- */

/** operator/hairGroom.js shellMaterial's patch ('hairGroom:409') on n, three's node version of its material. */
export function groomShellNode(m, n) {
  const U = m.userData.hair;
  const shells = H('uShells', 'float'), flow = H('uFlow', 'vec3'), wx = H('uFurWx', 'vec2');
  const hA = attribute('aHairA', 'vec4'), hD = attribute('aHairDir', 'vec4');
  const pos = positionGeometry, nrm = normalGeometry;
  // (the shells from just off the skin to the tip: the skin's own paint is the root)
  const hs = float(instanceIndex).add(1).div(max(1.0, shells));
  const T = traceHair(U, hs);
  const wet = max(clamp(wx.x, 0.0, 1.0), T.wet);
  const hL = hA.x.mul(float(1).sub(wet.mul(0.25))).mul(T.frz.mul(0.2).add(1));
  const hDir = normalize(hD.xyz.add(nrm.mul(float(1).sub(wet).mul(0.05).add(T.frz.mul(0.4)))).sub(vec3(0, wet.mul(0.6), 0).mul(step(0.02, hL))));
  const disp = hDir.mul(hs).mul(hL).add(nrm.mul(0.0003)).sub(vec3(0, hs.mul(hs).mul(hL).mul(wet.mul(0.4).add(0.15)), 0));
  const hT = normalize(hDir.sub(nrm.mul(dot(hDir, nrm))).add(1e-5));
  const hB = cross(nrm, hT);
  // (along the comb in strand lengths: a strand one cell long, as long as it is; across ~1.6 mm)
  const vSP = varying(vec3(dot(pos, hT).div(max(0.0012, hL.mul(0.9))), dot(pos, hB), dot(pos, nrm)));
  const vHA = varying(vec4(hA.x, hA.y, clamp(hA.z.add(wet.mul(0.6)).sub(T.frz.mul(0.5)), 0.0, 1.0), hA.w.add(T.frz.mul(0.8))));
  const vPat = varying(hD.w), vOut = varying(hs);
  const vRoot = varying(attribute('aRoot', 'vec3')), vTip = varying(attribute('aTip', 'vec3'));
  const tr = { W: varying(vec2(T.wet, T.sd)), S: varying(T.S), X: varying(T.xs) };
  // (for the strand's tangent: the layer's bind-pose place in mm, the comb across the skin, how much it rises off it)
  const vPb = varying(pos.add(disp).mul(1000)), vHT = varying(hT), vRise = varying(dot(hDir, nrm));
  const baseSetup = n.setupPosition.bind(n);
  n.setupPosition = (builder) => {
    positionLocal.addAssign(disp);
    return baseSetup(builder);
  };
  // (the wind's bend after skinning, as project_vertex has it)
  n.positionNode = positionLocal.add(flow.mul(hs.mul(hs).mul(hL).mul(1.5)));
  const P = furProps('gs');
  cutOut(n);
  n.colorNode = Fn(() => {
    const furOut = vOut;
    // the strands: cells across the comb (~1.6 mm), long along it; never finer than a pixel or two
    const acr = 620.0;
    const px = abs(fwidth(vSP.y.mul(acr)));
    const sc = exp2(max(0.0, ceil(log2(max(px.mul(0.8), 1e-4)))));
    const A = float(acr).div(sc);
    // a wave by the curl (across the strand, as it rises)
    const spx = vSP.x.add(hh(vec2(floor(vSP.y.mul(A)), 1.7)));
    const spy = vSP.y.add(sin(vOut.mul(7).add(hh(floor(vec2(spx, vSP.y.mul(A).mul(0.2)))).mul(6.28))).mul(vHA.w).mul(0.003));
    // clumps: the strands of a lock (5 across) drawn in towards its middle as they rise
    const cs = vec2(1.0, A.div(5));
    const sp0 = vec2(spx, spy);
    const cc = floor(sp0.mul(cs)).add(0.5).div(cs);
    const ck = max(0.22, float(1).sub(vHA.z.mul(vOut).mul(0.85)));
    const sp = cc.add(sp0.sub(cc).div(vec2(1.0, ck)));
    const q = floor(sp.mul(vec2(1.0, A)));
    const r = hh(q);
    const lenR = hh(q.add(5.3)).mul(0.55).add(0.45);
    const fx = fract(sp.y.mul(A)).sub(0.5);
    const thin = float(1).sub(vOut.div(lenR).mul(0.75)).mul(0.48);
    const fine = float(1).sub(smoothstep(0.6, 1.6, px));
    const cov = mix(1.0, clamp(thin.sub(abs(fx)).div(max(px.div(sc), 1e-4)).add(0.5), 0.0, 1.0), fine);
    If(r.greaterThan(vHA.y).or(vOut.greaterThan(lenR)).or(cov.lessThan(0.02)).or(cov.lessThan(ign(screenCoordinate.xy))), () => Discard());
    let c = mix(p22(vRoot), p22(vTip), smoothstep(0.0, 1.0, vOut.div(lenR)));
    c = c.mul(mix(1.0, hh(q.add(3.7)).mul(0.32).add(0.82), fine)).mul(vOut.mul(0.38).add(0.62));
    // the pattern painted in: darker spots (a region's markings)
    c = c.mul(float(1).sub(vPat.mul(0.55).mul(step(0.55, hh(floor(vSP.xy.mul(60))))).mul(step(0.01, vPat))));
    // (the trace map: stained or matted with mud, sand caught in it, this strand's wet)
    c = traced(c, tr, hh(q.add(11.3)));
    return vec4(furColour(c, furOut, tr, P), 1);
  })();
  if (m.userData.pileShadow) pileCast(n, U);
  return furLit(n, strandTangent(vPb, vHT, vRise), vOut, P);
}

/**
 * (WP-PILELOOK, the user's answer 900) A garment's pile's shadow on this path, as the WebGL path's operator/clothPile.js
 * pileDepth (render/furShadow.js furShellDepth): three's WebGPU shadow pass runs only the castShadowPositionNode and the
 * colour node's alpha (render/tslFur.js's note), so here the shells out as the colour pass sets them up (without the trace
 * map's frizz), skinned as an offset, the sway after (tslLook.js shellCastPosition); in that pass the fur's dither by how far
 * out × the cloth's dens (shellShadow's cover), the shells past clothKinds.json pileShadow.shells left out (every
 * ceil(drawn / shells)-th from the innermost cast). All only where the pile casts its shells' depth now (shellCastOn: the
 * tiers whose cards cast). Its uniforms are uniform nodes on the shell material's own uniform objects (U: the vectors
 * shared, the count read each draw): a material reference would resolve on the shadow pass's own material and throw.
 */
export function pileCast(n, U = n.userData.hair) {
  const shells = uniform(U.uShells.value).onObjectUpdate(() => U.uShells.value);
  const flow = uniform(U.uFlow.value), wx = uniform(U.uFurWx.value);
  const hA = attribute('aHairA', 'vec4'), hD = attribute('aHairDir', 'vec4'), nrm = normalGeometry;
  const hs = float(instanceIndex).add(1).div(max(1.0, shells));
  const wet = clamp(wx.x, 0.0, 1.0);
  const hL = hA.x.mul(float(1).sub(wet.mul(0.25)));
  const hDir = normalize(hD.xyz.add(nrm.mul(float(1).sub(wet).mul(0.05))).sub(vec3(0, wet.mul(0.6), 0).mul(step(0.02, hL))));
  const disp = hDir.mul(hs).mul(hL).add(nrm.mul(0.0003)).sub(vec3(0, hs.mul(hs).mul(hL).mul(wet.mul(0.4).add(0.15)), 0));
  n.castShadowPositionNode = shellCastPosition(disp, flow.mul(hs.mul(hs).mul(hL).mul(1.5)));
  // (1 for the shells that cast: every ceil(drawn / pileShadow.shells)-th from the innermost)
  const keep = varying(step(mod(float(instanceIndex), ceil(shells.div(CLOTH_KINDS.pileShadow.shells))), 0.5));
  const vS = varying(hs), vC = varying(hA.y);
  const shadow = Fn(() => {
    If(shellCastOn.greaterThan(0.5).and(keep.lessThan(0.5)), () => Discard());
    return shellShadow(vS, vC);
  })();
  n.colorNode = shadowOr(n.colorNode, shadow);
  return n;
}

/**
 * A strand's tangent in view space (a function for the light): the comb across the skin (vHT, a bind-pose direction in the
 * surface) carried through the surface's own map from its bind pose (vPb, in mm) to the view (its derivatives: the skinning
 * and the shell's offset as drawn), lifted off the skin as the strand rises (vRise: the strand's cosine with the normal).
 * Shared with the creatures' fur shells (tslFur.js), whose GLSL skins an object-space tangent the node path cannot reach.
 */
export function strandTangent(vPb, vHT, vRise) {
  return () => {
    const N = surfaceNormalView();
    const ex = dFdx(vPb), ey = dFdy(vPb), fx = dFdx(positionView), fy = dFdy(positionView);
    const a11 = dot(ex, ex), a12 = dot(ex, ey), a22 = dot(ey, ey), b1 = dot(ex, vHT), b2 = dot(ey, vHT);
    const t0 = fx.mul(a22.mul(b1).sub(a12.mul(b2))).add(fy.mul(a11.mul(b2).sub(a12.mul(b1))));
    const ts = normalize(t0.sub(N.mul(dot(t0, N))).add(vec3(1e-7)));
    const k = clamp(vRise, -1.0, 1.0);
    return normalize(ts.mul(sqrt(max(0.0, float(1).sub(k.mul(k))))).add(N.mul(k)));
  };
}

/* ------------------------------------------------------------- the lock cards ------------------------------------------------------------- */

/** operator/hairGroom.js cardMaterial's patch ('hairGroom:485') on n: the older lock cards (a long style past the clump cards). */
export function groomLockNode(m, n) {
  const U = m.userData.hair;
  const flow = H('uFlow', 'vec3'), time = H('uTime', 'float'), cardW = H('uCardW', 'float'), strands = H('uStrands', 'float'), wx = H('uFurWx', 'vec2');
  const aCard = attribute('aCard', 'vec4'), aSide = attribute('aSide', 'vec3');
  const nrm = normalGeometry;
  const ct = aCard.x;
  const T = traceHair(U, ct);
  const wet = max(clamp(wx.x, 0.0, 1.0), T.wet);
  const vCard = varying(vec2(aCard.y, ct));
  const vRoot = varying(attribute('aRoot', 'vec3')), vTip = varying(attribute('aTip', 'vec3'));
  const tr = { W: varying(vec2(T.wet, T.sd)), S: varying(T.S), X: varying(T.xs) };
  // (wider as there are fewer; wet: narrower, clumped, hanging straighter; before skinning, as begin_vertex)
  const baseSetup = n.setupPosition.bind(n);
  n.setupPosition = (builder) => {
    positionLocal.addAssign(
      aSide.mul(aCard.y.sub(0.5)).mul(cardW).mul(float(1).sub(wet.mul(0.45))).mul(T.frz.mul(0.5).add(1)).add(nrm.mul(T.frz).mul(ct).mul(0.012)),
    );
    return baseSetup(builder);
  };
  // the bend by the square of how far along, a flutter per lock by the wind's strength (after skinning, as project_vertex)
  const bend = ct.mul(ct).mul(aCard.w);
  n.positionNode = positionLocal
    .add(flow.mul(bend).mul(1.2).mul(float(1).sub(wet.mul(0.5))))
    .add(nrm.mul(sin(time.mul(7).add(aCard.z.mul(61)).add(ct.mul(5)))).mul(length(flow)).mul(ct).mul(0.012));
  const P = furProps('gl');
  cutOut(n);
  n.colorNode = Fn(() => {
    // its strands across the card (uStrands: 14 on a wide lock, a few on a fine card), each its own length, thinning to the tip
    const u = vCard.x.mul(strands);
    const px = max(fwidth(u), 1e-4);
    const k = floor(u);
    const len = select(strands.greaterThan(8.0), hh(vec2(k, 2.3)).mul(0.3).add(0.7), hh(vec2(k, 2.3)).mul(0.18).add(0.82));
    const fx = fract(u).sub(0.5);
    const fine = float(1).sub(smoothstep(0.6, 1.4, px));
    const hw = float(1).sub(vCard.y.div(len).mul(0.65)).mul(0.42);
    // (how much of this pixel the strand covers: its edge over the pixel's footprint; finer than a pixel, its share of it)
    const cov = clamp(hw.sub(abs(fx)).div(px).add(0.5), 0.0, 1.0);
    const a = mix(hw.mul(2), cov, fine).mul(float(1).sub(smoothstep(len.mul(0.8), len, vCard.y)));
    If(vCard.y.greaterThan(len).or(a.lessThan(0.02)).or(a.lessThan(ign(screenCoordinate.xy))), () => Discard());
    let c = mix(p22(vRoot), p22(vTip), smoothstep(0.0, 1.0, vCard.y));
    c = c.mul(mix(1.0, hh(vec2(k, 7.1)).mul(0.34).add(0.82), fine)).mul(vCard.y.mul(0.3).add(0.7));
    c = traced(c, tr, hh(vec2(k, floor(vCard.y.mul(40)))));
    return vec4(furColour(c, vCard.y, tr, P), 1);
  })();
  // the strand's tangent in view space: the way the lock runs root to tip on the screen (skinned as drawn), as the hair cards'
  const tangent = () => {
    const Pv = positionView, N = surfaceNormalView();
    const dp1 = dFdx(Pv), dp2 = dFdy(Pv), dv1 = dFdx(vCard.y), dv2 = dFdy(vCard.y);
    return normalize(cross(dp2, N).mul(dv1).add(cross(N, dp1).mul(dv2)).add(vec3(1e-7)));
  };
  return furLit(n, tangent, vCard.y, P);
}

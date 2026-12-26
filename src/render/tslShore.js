import * as THREE from 'three';
import {
  Fn, float, vec2, vec3, vec4, reference, uniformArray, varyingProperty, property, If, Discard, positionLocal, modelWorldMatrix, modelWorldMatrixInverse,
  cameraPosition, cameraViewMatrix, frontFacing, texture, select, smoothstep, clamp, max, min, floor, fract, dot, mix, sin, cos, sqrt, pow, exp,
  abs, normalize, length, cross, step, tanh, sinh, inverseSqrt, fwidth, reflect, distance,
} from 'three/tsl';
import RULES from '../files/rules/gpuPath.json' with { type: 'json' };
import { SEA_WAVES, DEEP, SHALLOW, ELEV } from './ocean.js';
import { WATER_UNIFORMS } from './waterSurface.js';
import { PURE, PART, SILT, SCAT0, SCAT_PART, SCAT_SILT, GREASE_ABS, SECCHI, N_WATER } from './waterOptics.js';
import { SWASH_RUN } from '../sim/seaState.js';
import { COAST, COAST_FOAM, SWASH_FAR } from './coastFoam.js';
import { seaNoise, seaHash } from './tslSea.js';

/**
 * The sea near the shore and its surface on the WebGPU path (FEAT-332 stage 3, WP-WGPU3B; AAA roadmap A15): the WebGL
 * patch 'ocean:805' (render/ocean.js makeMaterial with render/oceanShore.js SHORE_GLSL and SWASH_GLSL, render/coastFoam.js
 * COAST_GLSL, render/waterOptics.js WATER_GLSL and WATER_SURFACE_GLSL) in TSL, one port: every function below is the GLSL
 * function of the same name, the same numbers (the rules' and the GLSL's own), reading the same uniform holders (the
 * Ocean's `uniforms`, render/oceanShore.js SHORE_UNIFORMS, render/waterSurface.js WATER_UNIFORMS), so the code that drives
 * the WebGL sea drives this one (test/webgpuShore.test.js).
 *
 *  - the open sea's waves damped by the depth (oShoalDamp: shoaling, broken at 0.78 of it) and in a hull's lee;
 *  - the shore's wave (oShore: refracted to face the shore, shoaling, spilling or plunging) taking over in the shallows;
 *  - the swash (swashAt, swThick, oSwash, oSwashFar): the sea's surface run up the sand as a thin sheet and drained back,
 *    cut where it has left the sand; its foam (the front's lacy band, the bore's white water carried on it);
 *  - the water's colour by its depth (wSeenK, wTurbidAt), grey under a grey sky, lit through in the crests;
 *  - the foam: the surf lines, the shore wave breaking (oShoreFoam), the coast's line (oCoastFoam) out with the swash,
 *    the hull's, whitecaps, spindrift, churned water, laced; thinned over the land (oWashK);
 *  - the wind's ripples and the rain's rings in the normal, an oil film calming them;
 *  - the mirror (wReflection: the scene mirrored at the water's level, render/waterMirror.js drawing it on this path too,
 *    else the sky's colour) by the Fresnel equations, the sun's glitter, an oil film's rainbow.
 * Left (files/rules/gpuPath.json notPorted): the ships' and the spray's foam, the wakes' and wading rings, the bubbles,
 * the blood, the whirlpools, the swells, the hull mask (FEAT-320) and the scene seen through the water (the refraction's
 * copy is a GL blit).
 *
 *   seaWaves(xz, damp?)  -> { d, n }   render/ocean.js oWaves (world displacement and normal)
 *   seaNode(m, n)        -> n          the sea's node material (n: three's node version of m; tslMaterials.js dispatches)
 *   seaInputs(U)         -> the uniform nodes the port reads (U: the Ocean's uniforms, m.userData.seaU)
 */

const TAU = 6.2831853;
// (the hash and the value noise as WGSL functions, as the GLSL's: each inlined, the fragment was a hundred hashes long)
const hash = Fn(([p]) => seaHash(p)).setLayout({ name: 'seaHash', type: 'float', inputs: [{ name: 'p', type: 'vec2' }] });
const noise = Fn(([p]) => seaNoise(p)).setLayout({ name: 'seaNoise', type: 'float', inputs: [{ name: 'p', type: 'vec2' }] });
// (the GLSL writes these numbers with toFixed(3): the same here)
const r3 = (v) => Number(Number(v).toFixed(3));
const ref = (holder, t) => reference('value', t, holder);

// a texture a holder may not have yet (the depth map before a world's): a stand-in of one texel, linear as the real ones
// (three builds a texture with nearest filters as a textureLoad, and the program would keep that when the real one comes)
const STAND_IN = {};
function standIn(kind, rgba, half = false) {
  if (STAND_IN[kind]) return STAND_IN[kind];
  const data = half ? new Uint16Array(rgba.map((v) => THREE.DataUtils.toHalfFloat(v))) : new Uint8Array(rgba);
  const t = new THREE.DataTexture(data, 1, 1, THREE.RGBAFormat, half ? THREE.HalfFloatType : THREE.UnsignedByteType);
  t.magFilter = t.minFilter = THREE.LinearFilter;
  t.needsUpdate = true;
  return (STAND_IN[kind] = t);
}
const nearest = (t) => t?.minFilter === THREE.NearestFilter && t?.magFilter === THREE.NearestFilter;
/** A texture node following its holder's swapped texture (the depth map, the mirror's target), a stand-in until it has one. */
function liveTex(holder, fallback) {
  const t = texture(holder.value && !nearest(holder.value) ? holder.value : fallback);
  t.setUpdateMatrix?.(false);
  t.onRenderUpdate(() => {
    const v = holder.value ?? fallback;
    if (t.value !== v) t.value = v;
  });
  return t;
}

/** The uniform nodes the sea's port reads: the Ocean's own, the shore's, the shared water's (WATER_UNIFORMS). */
export function seaInputs(U) {
  const W = WATER_UNIFORMS;
  return {
    t: ref(U.uTime, 'float'), Hs: ref(U.uHs, 'float'), Tp: ref(U.uTp, 'float'), dir: ref(U.uDir, 'vec2'), steep: ref(U.uSteep, 'float'),
    wind: ref(U.uWind, 'float'), rain: ref(U.uRain, 'float'), grey: ref(U.uGrey, 'float'), sky: ref(U.uSky, 'color'), level: ref(U.uLevel, 'float'),
    box: ref(U.uDepthBox, 'vec4'), skirt: ref(U.uSkirt, 'vec4'), still: ref(U.uStill, 'vec4'), grid: ref(U.uSeaGrid, 'vec4'),
    hasBathy: ref(U.uHasBathy, 'float'), bathyBox: ref(U.uBathyBox, 'vec4'), hasHole: ref(U.uHasHole, 'float'), hole: ref(U.uHole, 'vec4'), hull: ref(U.uHull, 'vec4'),
    hasIce: ref(U.uHasIce, 'float'), shoreOn: ref(U.uShoreOn, 'float'), coastOn: ref(U.uCoastOn, 'float'),
    depthTex: liveTex(U.uDepthTex, standIn('deep', [255, 0, 255, 0])),
    bathyTex: liveTex(U.uBathy, standIn('bathy', [0, 0, 0, 0])),
    iceTex: liveTex(U.uIceTex, standIn('ice', [0, 0, 0, 0])),
    shoreTex: liveTex(U.uShoreTex, standIn('shore', [0, 0, 0, COAST.range], true)),
    // the shared water's
    swash: ref(W.uWSwash, 'vec4'), wt: ref(W.uWTime, 'float'), sunDir: ref(W.uWSunDir, 'vec3'), sunCol: ref(W.uWSunCol, 'color'), sun: ref(W.uWSun, 'float'),
    clarity: ref(W.uWClarity, 'float'), turbid: ref(W.uWTurbid, 'float'), grease: ref(W.uWGrease, 'float'), turb: ref(W.uWTurb, 'float'),
    mirrorOn: ref(W.uWMirrorOn, 'float'), mirrorY: ref(W.uWMirrorY, 'float'), mirrorMat: ref(W.uWMirrorMat, 'mat4'), mirrorRect: ref(W.uWMirrorRect, 'vec4'),
    mirror: liveTex(W.uWMirror, standIn('mirror', [0, 0, 0, 0])),
  };
}

/* ------------------------------------------------------------ the open sea ------------------------------------------------------------ */

/** render/ocean.js oWaves: every wave of SEA_WAVES (as gerstnerAt) moving the point and its normal (world); damp: oDamp's. */
export function seaWaves(xz, damp = null) {
  const waves = uniformArray(SEA_WAVES.uWaves.value, 'vec4');
  const steep = ref(SEA_WAVES.uSteep, 'float');
  const t = ref(SEA_WAVES.uTime, 'float');
  const o = ref(SEA_WAVES.uSeaOrigin, 'vec2');
  const N = SEA_WAVES.uWaves.value.length;
  let d = vec3(0), dx = vec3(1, 0, 0), dz = vec3(0, 0, 1);
  for (let k = 0; k < N; k++) {
    const w = waves.element(k);
    const kk = max(w.z, 1e-5), a = damp ? w.w.mul(damp) : w.w;
    const om = sqrt(kk.mul(9.81));
    const ph = kk.mul(dot(w.xy, xz.add(o))).sub(om.mul(t)).add(k * 1.7);
    const s = sin(ph), c = cos(ph);
    const q = clamp(steep.div(kk.mul(max(w.w, 1e-4)).mul(N)), 0.0, 1.0);
    d = d.add(vec3(q.mul(a).mul(w.x).mul(c), a.mul(s), q.mul(a).mul(w.y).mul(c)));
    const wa = kk.mul(a);
    dx = dx.add(vec3(q.negate().mul(w.x).mul(w.x).mul(wa).mul(s), w.x.mul(wa).mul(c), q.negate().mul(w.x).mul(w.y).mul(wa).mul(s)));
    dz = dz.add(vec3(q.negate().mul(w.x).mul(w.y).mul(wa).mul(s), w.y.mul(wa).mul(c), q.negate().mul(w.y).mul(w.y).mul(wa).mul(s)));
  }
  return { d, n: normalize(cross(dz, dx)) };
}

/* --------------------------------------------------- the depth map and the ground --------------------------------------------------- */

const boxUv = (S, xz) => xz.sub(S.box.xy).div(S.box.zw.sub(S.box.xy));
const inBox = (uv) => uv.x.greaterThanEqual(0).and(uv.y.greaterThanEqual(0)).and(uv.x.lessThanEqual(1)).and(uv.y.lessThanEqual(1));
/** oSkirtUv: a point past a side the shore's land is carried on past, pulled back in along that axis. */
function skirtUv(S, uv) {
  const k = S.skirt;
  const cx = uv.x.lessThan(0).and(k.x.greaterThan(0.5)).or(uv.x.greaterThan(1).and(k.y.greaterThan(0.5)));
  const cz = uv.y.lessThan(0).and(k.z.greaterThan(0.5)).or(uv.y.greaterThan(1).and(k.w.greaterThan(0.5)));
  return vec2(select(cx, clamp(uv.x, 0, 1), uv.x), select(cz, clamp(uv.y, 0, 1), uv.y));
}
/** How far in from the field's edge (m), not along a side the shore goes on past (oDepth's and oShore's `inside`). */
function insideOf(S, uv, size) {
  const k = S.skirt;
  const ins = min(uv, vec2(1).sub(uv)).mul(size);
  const ix = select(k.x.greaterThan(0.5).and(uv.x.lessThan(0.5)).or(k.y.greaterThan(0.5).and(uv.x.greaterThanEqual(0.5))), float(1e3), ins.x);
  const iz = select(k.z.greaterThan(0.5).and(uv.y.lessThan(0.5)).or(k.w.greaterThan(0.5).and(uv.y.greaterThanEqual(0.5))), float(1e3), ins.y);
  return min(ix, iz);
}
/** oDepth: the water's depth at xz (the map inside the scene, a shelf falling away outside it, the island group's floor). */
export function oDepth(S, xz) {
  const size = S.box.zw.sub(S.box.xy);
  const uv0 = boxUv(S, xz);
  const dt = S.depthTex.sample(clamp(uv0, 0, 1));
  const d0 = dt.r.mul(DEEP);
  const d = mix(dt.b.mul(SHALLOW), d0, smoothstep(r3(SHALLOW * 0.7), SHALLOW, d0));
  const uv = skirtUv(S, uv0);
  const o = length(max(max(uv.negate(), uv.sub(1)), 0).mul(size));
  const inside = insideOf(S, uv, size);
  const edge = max(0, float(5).sub(inside));
  const ub = xz.sub(S.bathyBox.xy).div(S.bathyBox.zw.sub(S.bathyBox.xy));
  const b = S.bathyTex.sample(clamp(ub, 0, 1)).r;
  const bathy = select(d.greaterThan(DEEP - 0.5).or(o.greaterThan(0)), b, mix(b, d, smoothstep(0, 6, inside)));
  return select(S.hasBathy.greaterThan(0.5), bathy, d.add(edge.mul(edge).mul(0.45)).add(o.mul(0.6)));
}
/** oElev: the ground's height over the still sea (the depth map's fourth channel). */
export function oElev(S, xz) {
  const uv = skirtUv(S, boxUv(S, xz));
  return select(inBox(uv), S.depthTex.sample(uv).a.mul(ELEV[1] - ELEV[0]).add(ELEV[0]), float(ELEV[0]));
}
const oElevGrad = (S, xz) => {
  const e = 0.25;
  return vec2(oElev(S, xz.add(vec2(e, 0))).sub(oElev(S, xz.sub(vec2(e, 0)))), oElev(S, xz.add(vec2(0, e))).sub(oElev(S, xz.sub(vec2(0, e))))).div(2 * e);
};
/** oHull: the distance (m) from the hull's footprint, large without one. */
function oHull(S, xz) {
  const c = S.hull.xy.add(S.hull.zw).mul(0.5), e = S.hull.zw.sub(S.hull.xy).mul(0.5);
  const q = abs(xz.sub(c)).sub(e);
  return select(S.hasHole.lessThan(0.5), float(1e4), length(max(q, 0)).add(min(max(q.x, q.y), 0)));
}
/** oIce: the sea frozen over here (0..1). */
function oIce(S, xz) {
  const uv = boxUv(S, xz);
  return select(S.hasIce.greaterThan(0.5).and(inBox(uv)), S.iceTex.sample(uv).r, float(0));
}

/* ------------------------------------------------------------- the shore ------------------------------------------------------------- */

// (tanh of a large argument is inf / inf on a GPU that works it out by exp: its argument held where it is 1 already)
const tanhS = (x) => tanh(min(x, 9.0));
/** oKh: k·h of a wave of period uTp in h m of water (Fenton and McKee). */
function oKh(S, h) {
  const om = float(TAU).div(S.Tp);
  const kh0 = max(1e-4, om.mul(om).div(9.81).mul(h));
  return kh0.div(pow(tanhS(pow(kh0, 0.75)), 0.6666667));
}
/** oKs: shoaling, the height over the open sea's. */
function oKs(S, h) {
  const kh = min(oKh(S, max(h, 0.02)), 8.0);
  const n = float(1).add(kh.mul(2).div(sinh(kh.mul(2)))).mul(0.5);
  return inverseSqrt(n.mul(2).mul(tanhS(kh)));
}
/** oShoalDamp: the open sea's waves by the depth under them (sim/seaState.js shoalFactor). */
export function oShoalDamp(S, depth) {
  const Hs = S.Hs;
  const v = max(smoothstep(0, Hs.mul(0.5), depth).mul(0.12), min(min(max(1.0, oKs(S, depth)), max(depth, 0).mul(0.78).div(max(Hs, 0.03))), 1.6));
  return select(depth.greaterThan(S.Tp.mul(S.Tp).mul(0.6)), float(1), v);
}
// SWASH_GLSL's wave count and groups
const swJit = (p) => sin(p.x.mul(0.21).add(p.y.mul(0.07)).add(1.3)).mul(0.12).add(sin(p.y.mul(0.13).sub(p.x.mul(0.29)).add(4.1)).mul(0.08)).add(sin(p.x.mul(0.47).add(p.y.mul(0.31))).mul(0.05));
const swGroup = (n) => fract(sin(n.mul(1.7)).mul(3.1).add(n.mul(0.618))).mul(0.6).add(0.7);
const swGroupAt = (u) => {
  const c = u.sub(0.75), n = floor(c);
  return mix(swGroup(n), swGroup(n.add(1)), smoothstep(0, 1, c.sub(n)));
};
const swLobe = (p, n) => sin(p.x.mul(0.8).add(n.mul(1.9))).mul(sin(p.y.mul(0.8).add(n.mul(1.3)))).mul(0.3).add(0.5).add(sin(p.x.mul(2.1).sub(p.y.mul(1.7)).add(n.mul(3.1))).mul(0.2));

/** oShore: the shore's wave at xz in `depth` m of water: { d (its displacement), n (its normal), brk (how hard it breaks, + 2 plunging), m (its share) }. */
export function oShore(S, xz, depth) {
  const size = S.box.zw.sub(S.box.xy);
  const uv = skirtUv(S, boxUv(S, xz));
  const Tp = S.Tp, Hs = S.Hs;
  const L0 = Tp.mul(Tp).mul(1.5613);
  const m1 = float(1).sub(smoothstep(L0.mul(0.15), L0.mul(0.4), depth)).mul(smoothstep(0, 6, insideOf(S, uv, size)));
  const s = S.shoreTex.sample(uv);
  const e = vec2(0.6).div(size);
  const tx = S.shoreTex.sample(uv.add(vec2(e.x, 0))).r.sub(S.shoreTex.sample(uv.sub(vec2(e.x, 0))).r);
  const tz = S.shoreTex.sample(uv.add(vec2(0, e.y))).r.sub(S.shoreTex.sample(uv.sub(vec2(0, e.y))).r);
  const g = vec2(tx, tz), gl = length(g);
  const ok = S.shoreOn.greaterThan(0.5).and(depth.greaterThan(0)).and(inBox(uv)).and(m1.greaterThan(0)).and(gl.greaterThanEqual(1e-5));
  const d = g.negate().div(max(gl, 1e-5)); // towards the shore
  const om = float(TAU).div(Tp);
  const k = oKh(S, depth).div(max(depth, 0.02));
  // refraction: the open sea's crests at theta0 to the shore's normal, turned to theta here
  const c0 = float(9.81).div(om), c = om.div(k);
  const ct0 = max(0.2, dot(S.dir, d));
  const st = clamp(sqrt(float(1).sub(ct0.mul(ct0))).mul(c).div(c0), 0, 0.999);
  const Kr = sqrt(ct0.div(sqrt(float(1).sub(st.mul(st)))));
  const swU = s.r.add(S.t).div(Tp).add(swJit(xz));
  const H0 = Hs.mul(swGroupAt(swU)).mul(oKs(S, depth)).mul(Kr);
  const Hb = depth.mul(0.78);
  const H = min(H0, Hb);
  const brk = smoothstep(0.85, 1.0, H0.div(max(Hb, 1e-3)));
  // spilling or plunging: the Iribarren number of the beach's slope
  const plunge = smoothstep(0.4, 0.7, s.g.div(sqrt(max(Hs, 0.03).div(L0))));
  const a = H.mul(0.5);
  const ph = swU.mul(TAU);
  const sp = sin(ph), cp = cos(ph);
  const qa = clamp(brk.mul(0.5).add(0.35).add(plunge.mul(brk).mul(0.1)), 0, 0.95).mul(min(1, k.mul(a).mul(8))).div(k);
  const disp = vec3(d.x.mul(qa).mul(cp), a.negate().mul(sp), d.y.mul(qa).mul(cp));
  const sl = d.mul(a.mul(k).mul(cp));
  return {
    d: select(ok, disp, vec3(0)),
    n: select(ok, normalize(vec3(sl.x.negate(), 1, sl.y.negate())), vec3(0, 1, 0)),
    brk: select(ok, brk.add(plunge.mul(2).mul(step(0.01, brk))), float(0)),
    m: select(ok, m1, float(0)),
  };
}
/** oShoreFoam: the white water of the shore's wave breaking (spilling: down its front; plunging: where the curl lands). */
export function oShoreFoam(S, xz, brk, m) {
  const uv = skirtUv(S, boxUv(S, xz));
  const ph = S.shoreTex.sample(uv).r.add(S.t).div(S.Tp).add(swJit(xz)).mul(TAU);
  const plunge = step(2.0, brk);
  const b = brk.sub(plunge.mul(2));
  const crest = sin(ph).negate(), front = cos(ph).negate();
  const spill = smoothstep(0.3, 0.9, crest).mul(smoothstep(-0.2, 0.6, front)).add(smoothstep(-0.2, 0.8, crest).mul(0.35));
  const curl = smoothstep(0.75, 0.98, front).mul(smoothstep(-0.2, 0.4, crest)).mul(1.2).add(smoothstep(0, 1, crest).mul(0.25));
  return select(m.greaterThan(0).and(brk.greaterThan(0)), clamp(mix(spill, curl, plunge).mul(b).mul(m), 0, 1), float(0));
}

/* ------------------------------------------------------------- the swash ------------------------------------------------------------- */

const UP = r3(SWASH_RUN.up), DOWN = r3(SWASH_RUN.down);
const swFrontAt = (ph) => {
  const run = select(ph.lessThan(UP), float(1).sub(pow(float(1).sub(ph.div(UP)), 2.0)), pow(max(0, float(1).sub(ph.sub(UP).div(r3(1 - SWASH_RUN.up)))), 1.6));
  return run.mul(r3(1 + SWASH_RUN.down)).sub(DOWN);
};
/** swashAt: (its front over the still sea (m, ragged), its phase 0..1, this wave's reach (m), its number); far: swFar. */
export function swashAt(S, p, t, far) {
  const u = t.mul(S.swash.y).add(swJit(p));
  const n = floor(u.sub(0.75));
  const ph = u.sub(0.75).sub(n);
  const R = S.swash.x.mul(swGroup(n)).mul(swLobe(p, n).mul(0.5).add(0.75));
  const rag = R.mul(noise(p.mul(1.3).add(2.9)).sub(0.5).mul(0.12).add(noise(p.mul(4.1)).sub(0.5).mul(0.06).mul(float(1).sub(far))));
  return vec4(R.mul(swFrontAt(ph)).add(rag), ph, R, n);
}
/** swThick: the sheet's depth s m under its front. */
export function swThick(S, s, ph) {
  const b = smoothstep(UP, 1.0, ph);
  return select(s.lessThanEqual(0), max(s.sub(0.02), -0.3), min(S.swash.z.mul(float(1).sub(b.mul(0.55))), mix(r3(SWASH_RUN.k), r3(SWASH_RUN.kBack), b).mul(s).add(0.006)));
}
/** oGridStep: the sea's mesh's spacing (m) r m from its middle. */
const oGridStep = (S, r) => max(select(r.lessThan(S.grid.x), S.grid.x.div(S.grid.y.mul(0.6)), r.mul(S.grid.w).div(S.grid.y.mul(0.4))), r.mul(TAU).div(max(S.grid.z, 1)));
/** oSwashFar: a swash vertex far off, just past the front lifted over the sand (the pixels cut the edge). */
function oSwashFar(y, e, s, sp) {
  const F = SWASH_FAR;
  const lod = smoothstep(r3(F.lod[0]), r3(F.lod[1]), sp);
  const keep = lod.lessThanEqual(0).or(e.lessThanEqual(-0.42)).or(s.lessThan(max(r3(F.bandMin), sp.mul(r3(F.band))).negate()));
  return select(keep, y, mix(y, max(y, e.add(max(r3(F.liftMin), sp.mul(r3(F.lift))))), lod));
}

/* ------------------------------------------------------------- the coast ------------------------------------------------------------- */

const CF = COAST_FOAM;
/** oCoast: the signed distance (m) to the waterline (the shore texture's fourth channel). */
function oCoast(S, xz) {
  const uv = skirtUv(S, boxUv(S, xz));
  return select(S.coastOn.lessThan(0.5).or(inBox(uv).not()), float(r3(COAST.range)), clamp(S.shoreTex.sample(uv).a, -r3(COAST.range), r3(COAST.range)));
}
/** oCoastFoam: the white line where the sea meets the land. */
function oCoastFoam(S, xz, sd, run, beat) {
  const W = S.Hs.mul(r3(CF.perHs)).add(r3(CF.width));
  const w = W.mul(run.mul(r3(1 - CF.lo)).add(r3(CF.lo)));
  const rag = noise(xz.mul(r3(CF.ragScale)).add(7.3)).mul(0.65).add(noise(xz.mul(r3(CF.ragScale * 3.1)).sub(S.t.mul(0.2))).mul(0.35));
  const x = max(0, sd.add(rag.sub(0.5).mul(r3(CF.rag)).mul(W)));
  return float(1).sub(smoothstep(0, w, x)).mul(beat.mul(r3(CF.amp)).add(r3(CF.base)));
}
const oWashK = (thick, sd) => mix(1, smoothstep(0, r3(CF.wash), thick), smoothstep(0, r3(CF.washIn), sd.negate()));
const oFoamDepth = (dep, e) => mix(max(e.negate(), 0), dep, smoothstep(r3(CF.shallow[0]), r3(CF.shallow[1]), dep));

/* ------------------------------------------------------- the water's optics ------------------------------------------------------- */

const v3 = (a) => vec3(...a.map((x) => Number(x.toFixed(5))));
const wTurbidAt = (S, depth) => clamp(S.turbid.add(S.turb.mul(exp(max(depth, 0).negate().div(3)).mul(0.6).add(0.15))), 0, 1);
const wAbsorb = (S, t) => v3(PURE).add(v3(PART).mul(float(1).sub(S.clarity))).add(v3(SILT).mul(t)).add(S.grease.mul(Number(GREASE_ABS.toFixed(3))));
const wScatter = (S, t) => float(Number(SCAT0.toFixed(4))).add(float(1).sub(S.clarity).mul(Number(SCAT_PART.toFixed(3)))).add(t.mul(Number(SCAT_SILT.toFixed(3))));
function wDeep(S, t) {
  const a = wAbsorb(S, t);
  const b = vec3(wScatter(S, t)).add(vec3(0.0006, 0.0012, 0.0026));
  return b.div(a.add(b)).mul(0.42).mul(mix(vec3(1), vec3(1.0, 0.92, 0.68), t));
}
const wVis = (S, t) => min(60.0, float(Number(SECCHI.toFixed(2))).div(wAbsorb(S, t).y.add(wScatter(S, t))));
function wSeenK(S, floorCol, depth, t, k) {
  const a = wAbsorb(S, t), s = wScatter(S, t), d = max(depth, 0);
  const T = exp(k.negate().mul(a.add(s)).mul(d));
  const Ta = exp(k.negate().mul(a).mul(d));
  return floorCol.mul(T.mul(0.6).add(Ta.mul(exp(k.mul(-0.5).mul(s).mul(d))).mul(0.4))).add(wDeep(S, t).mul(vec3(1).sub(T)));
}
const wPath = (S, V) => float(1).div(max(0.35, normalize(S.sunDir).y)).add(float(1).div(max(0.3, abs(V.y))));
/** wFresnel: the share water (n = 1.333) reflects at cos i. */
export function wFresnel(cosI) {
  const n = Number(N_WATER.toFixed(3));
  const c = clamp(abs(cosI), 0, 1);
  const cosT = sqrt(max(0, float(1).sub(float(1).sub(c.mul(c)).div(n * n))));
  const rs = c.sub(cosT.mul(n)).div(c.add(cosT.mul(n)));
  const rp = c.mul(n).sub(cosT).div(c.mul(n).add(cosT));
  return rs.mul(rs).add(rp.mul(rp)).mul(0.5);
}
/** wReflection: the scene mirrored at the water's level (render/waterMirror.js's planar pass), else the sky's colour. */
export function wReflection(S, P, N, sky) {
  const w = float(1).sub(smoothstep(0.15, 0.6, abs(P.y.sub(S.mirrorY))));
  const E = cameraPosition;
  const Q = select(abs(E.y.sub(P.y)).greaterThan(1e-3), E.add(P.sub(E).mul(E.y.sub(S.mirrorY).div(E.y.sub(P.y)))), P);
  const c = S.mirrorMat.mul(vec4(Q, 1));
  // the ripples tilt the mirror: the reflected ray swings by twice their slope
  const uv = clamp(c.xy.div(max(c.w, 1e-6)).add(clamp(N.xz.mul(vec2(0.45, -0.3)), -0.06, 0.06)), S.mirrorRect.xy, S.mirrorRect.zw);
  const on = S.mirrorOn.greaterThan(0.5).and(w.greaterThan(0)).and(c.w.greaterThan(0));
  return select(on, mix(sky, S.mirror.sample(uv).rgb, w), sky);
}
/** wSlick: an oil film, in patches, drifting (0..1). */
function wSlick(S, xz) {
  const g = S.grease;
  const n = noise(xz.mul(0.06).add(S.wt.mul(0.01))).mul(0.65).add(noise(xz.mul(0.21).sub(S.wt.mul(0.02))).mul(0.35));
  return select(g.lessThanEqual(0), float(0), smoothstep(float(1).sub(g.mul(1.1)), float(1.05).sub(g.mul(0.85)), n).mul(g));
}
/** wSheen: an oil film's thin-film colours. */
function wSheen(S, N, V, xz, slick) {
  const th = noise(xz.mul(0.18).add(S.wt.mul(0.02))).mul(1.4).add(noise(xz.mul(0.5).sub(S.wt.mul(0.01))).mul(0.4)).add(abs(normalize(V).y).mul(0.5));
  const rainbow = cos(vec3(th).add(vec3(0, 0.33, 0.67)).mul(6.2832)).mul(0.5).add(0.5);
  return rainbow.sub(0.35).mul(slick).mul(pow(float(1).sub(abs(dot(N, V))), 2.0).mul(0.3).add(0.12));
}
/** wGlint: the sun mirrored in the waves, a narrow core and a broad glitter path. */
function wGlint(S, N, V, xz, slick) {
  const s = max(dot(reflect(V.negate(), N), normalize(S.sunDir)), 0);
  const spark = smoothstep(0.55, 0.95, noise(xz.mul(9).add(vec2(S.wt.mul(2.3), S.wt.mul(-1.7)))).mul(0.6).add(noise(xz.mul(23).sub(S.wt.mul(3.1))).mul(0.4)));
  const core = pow(s, mix(900.0, 2400.0, slick)).mul(14.0);
  const path = pow(s, 70.0).mul(spark.mul(5).add(0.25)).mul(float(1).sub(slick.mul(0.8)));
  return select(S.sun.lessThanEqual(0), vec3(0), S.sunCol.mul(S.sun).mul(core.add(path)));
}

/* ------------------------------------------------------------ the material ------------------------------------------------------------ */

/**
 * The sea's node material (n: three's node version of the WebGL sea's MeshStandardMaterial): ocean.js makeMaterial's vertex
 * and fragment patches as TSL. Its surface worked out once, in the colour's function (as tslMaterials.js apply), the
 * other slots reading the properties it sets.
 */
export function seaNode(m, n) {
  const U = m.userData.seaU;
  const S = seaInputs(U);
  n.name = 'tsl:sea';
  /* the vertex: the waves, the shore's wave, the swash (one function: the moved point and the varyings worked out once) */
  const vWorld = varyingProperty('vec3', 'v_seaWorld'), vCrest = varyingProperty('float', 'v_seaCrest');
  n.positionNode = Fn(() => {
    const wp = modelWorldMatrix.mul(vec4(positionLocal, 1)).xyz.toVar('sea_wp');
    const vx = wp.xz;
    const vDep = oDepth(S, vx).toVar('sea_vdep');
    const ice = oIce(S, vx).toVar('sea_ice');
    const vDamp = oShoalDamp(S, vDep).mul(mix(0.6, 1.0, smoothstep(-1.0, S.Hs.mul(3).add(6), oHull(S, vx)))).mul(float(1).sub(ice));
    const sh = oShore(S, vx, vDep);
    const sM = sh.m.mul(float(1).sub(ice));
    const d = mix(seaWaves(vx, vDamp).d, sh.d, sM).toVar('sea_d');
    // (a cenote's pool: the sea's swell only felt in it, no swash up its walls)
    const still = S.still.w.greaterThan(0.5).and(distance(vx, S.still.xy).lessThan(S.still.z));
    d.assign(select(still, d.mul(0.3), d));
    const e = oElev(S, vx).toVar('sea_ve');
    const swOn = still.not().and(S.swash.w.greaterThan(0.5)).and(e.greaterThan(-0.45)).and(e.lessThan(1.2));
    const sp = oGridStep(S, distance(vx, cameraPosition.xz));
    const vsw = swashAt(S, vx, S.t, smoothstep(r3(SWASH_FAR.lod[0]), r3(SWASH_FAR.lod[1]), sp)).toVar('sea_vsw');
    const y = oSwashFar(e.add(swThick(S, vsw.x.sub(e), vsw.y)), e, vsw.x.sub(e), sp);
    const swBv = select(swOn, smoothstep(-0.4, -0.12, e), float(0)).toVar('sea_swbv');
    d.assign(vec3(d.x.mul(float(1).sub(swBv)), mix(d.y, y, swBv), d.z.mul(float(1).sub(swBv))));
    vWorld.assign(wp.add(d));
    vCrest.assign(d.y.div(max(S.Hs.mul(0.5), 0.05)).mul(float(1).sub(swBv)));
    return positionLocal.add(modelWorldMatrixInverse.mul(vec4(d, 0)).xyz);
  })();

  /* the fragment: the surface, worked out once */
  const pN = property('vec3', 'sea_N'), pFoam = property('float', 'sea_foam'), pFres = property('float', 'sea_fres');
  const pA = property('float', 'sea_alpha'), pV = property('vec3', 'sea_V'), pSlick = property('float', 'sea_slick');
  const surface = Fn(() => {
    const xz = vWorld.xz;
    // the hull's footprint: no sea inside the ship; frozen over: the ice is drawn there
    If(S.hasHole.greaterThan(0.5).and(xz.x.greaterThan(S.hole.x)).and(xz.x.lessThan(S.hole.z)).and(xz.y.greaterThan(S.hole.y)).and(xz.y.lessThan(S.hole.w)), () => Discard());
    If(oIce(S, xz).greaterThan(0.5), () => Discard());
    const t = S.t;
    const slick = wSlick(S, xz).toVar('sea_slk');
    const dep = oDepth(S, xz).toVar('sea_dep');
    const hd = oHull(S, xz);
    const dmp = oShoalDamp(S, dep).mul(mix(0.6, 1.0, smoothstep(-1.0, S.Hs.mul(3).add(6), hd)));
    const shf = oShore(S, xz, dep);
    const sB = shf.brk.toVar('sea_sB'), sMf = shf.m.toVar('sea_sM');
    const N = normalize(mix(seaWaves(xz, dmp).n, shf.n, sMf)).toVar('sea_n');
    // the swash: past its front no water (the sand); on the sand a sheet as deep as it is, lying as the sand does
    const far = smoothstep(r3(SWASH_FAR.px[0]), r3(SWASH_FAR.px[1]), length(fwidth(xz)));
    const el = oElev(S, xz).toVar('sea_el');
    const elW = fwidth(el);
    const on = S.swash.w.greaterThan(0.5).and(el.greaterThan(-0.45)).and(el.lessThan(1.2));
    const sw = swashAt(S, xz, t, far).toVar('sea_sw');
    const ys = el.add(swThick(S, sw.x.sub(el), sw.y));
    const s = sw.x.sub(el).toVar('sea_s');
    If(on.and(s.lessThan(0).and(el.greaterThan(-0.42)).or(el.greaterThan(-0.05).and(vWorld.y.sub(S.level).lessThan(el.sub(0.004))))), () => Discard());
    const swB = select(on, smoothstep(-0.4, -0.12, el), float(0)).toVar('sea_swB');
    const sheet = select(on, max(0, mix(dep.add(vWorld.y).sub(S.level), ys.sub(el), swB)), float(0));
    const g = oElevGrad(S, xz).toVar('sea_g');
    const gl = length(g);
    N.assign(select(on, normalize(mix(N, normalize(vec3(g.x.negate(), 1, g.y.negate())), swB.mul(smoothstep(0, 0.05, s)))), N));
    const run = clamp(sw.x.div(max(sw.z, 1e-3)), 0, 1);
    const swRun = select(on, run, float(-1));
    const up = step(sw.y, UP);
    const lace0 = noise(xz.mul(5).add(t.mul(0.25))).mul(0.6).add(mix(noise(xz.mul(14)), 0.5, far).mul(0.4));
    const bw0 = lace0.mul(0.05).add(0.03);
    const bw = max(bw0, elW.mul(Number(SWASH_FAR.aa.toFixed(1))).add(0.006));
    const band0 = float(1).sub(smoothstep(0.006, bw, s)).mul(smoothstep(0, max(0.004, elW), s)).mul(mix(1, bw0.div(bw), r3(SWASH_FAR.keep)));
    const band = band0.mul(mix(run.mul(0.6).add(0.25), 1, up)).mul(smoothstep(0.25, 0.55, lace0.add(band0.mul(0.3))));
    const inl = select(gl.greaterThan(1e-4), g.div(max(gl, 1e-4)), vec2(0));
    const fp = xz.sub(inl.mul(sw.x.div(max(gl, 0.04))).mul(0.6));
    const carried = exp(sw.y.mul(-3)).mul(smoothstep(0.42, 0.78, noise(fp.mul(3)).mul(0.6).add(mix(noise(fp.mul(9)), 0.5, far).mul(0.4))));
    const swFoam = select(on, max(band, carried.mul(smoothstep(0, 0.02, s))).mul(swB), float(0));
    // ripples (wind) and rain rings: only in the normal
    const rip = min(S.wind, 12.0).mul(0.012).add(0.02).add(S.rain.mul(0.05)).mul(S.turb.mul(2.5).add(1)).mul(float(1).sub(slick.mul(0.85)));
    const p1 = xz.mul(1.7).add(vec2(t.mul(0.6), t.mul(0.2)));
    const p2 = xz.mul(4.3).sub(vec2(t.mul(0.3), t.mul(-0.7)));
    const ee = 0.05;
    const r0 = noise(p1).add(noise(p2).mul(0.5));
    const rx = noise(p1.add(vec2(ee, 0))).add(noise(p2.add(vec2(ee, 0))).mul(0.5));
    const rz = noise(p1.add(vec2(0, ee))).add(noise(p2.add(vec2(0, ee))).mul(0.5));
    N.assign(normalize(N.add(vec3(rx.sub(r0).div(-ee), 0, rz.sub(r0).div(-ee)).mul(rip))));
    {
      const cell = floor(xz.mul(3));
      const t0 = hash(cell);
      const age = fract(t.mul(1.3).add(t0));
      const ctr = cell.add(vec2(hash(cell.add(3.1)), hash(cell.add(7.7)))).div(3);
      const rr = length(xz.sub(ctr));
      const ring = exp(pow(rr.sub(age.mul(0.22)).mul(40), 2.0).negate()).mul(float(1).sub(age)).mul(step(t0, S.rain));
      const dv = xz.sub(ctr).div(max(rr, 1e-3));
      N.assign(select(S.rain.greaterThan(0), normalize(N.add(vec3(dv.x, 0, dv.y).mul(ring).mul(0.4))), N));
    }
    const V = normalize(cameraPosition.sub(vWorld));
    const fres = wFresnel(abs(dot(N, V)));
    // the water's colour by its depth (render/waterOptics.js): the floor's light back up in the shallows, the deep's scatter
    const dep2 = max(mix(oFoamDepth(dep, el), sheet, swB), 0).toVar('sea_dep2');
    const depO = select(S.hasBathy.greaterThan(0.5), dep2, dep2.add(smoothstep(8.0, 11.5, dep2).mul(400)));
    const T = wTurbidAt(S, depO).toVar('sea_T');
    let wcol = wSeenK(S, vec3(0.6, 0.53, 0.38), depO, T, wPath(S, V));
    // under a grey sky the sea goes grey-green; light scattered in the crests
    wcol = mix(wcol, vec3(0.16, 0.22, 0.23).mul(float(1).sub(exp(dep2.negate().div(3))).mul(0.4).add(0.6)), S.grey.mul(0.55));
    wcol = wcol.add(vec3(0.02, 0.1, 0.09).mul(clamp(vCrest, 0, 1)).mul(float(1).sub(S.grey.mul(0.6))).mul(float(1).sub(T.mul(0.6))));
    // the foam: surf lines, the coast's line, against the hull, whitecaps, spindrift, churned water, the shore's breakers, the swash's
    const fn = noise(xz.mul(2.2).add(t.mul(0.15))).mul(0.6).add(noise(xz.mul(7).sub(t.mul(0.3))).mul(0.4)).toVar('sea_fn');
    const Hs = S.Hs;
    const reach = max(0.6, Hs).mul(1.4);
    const surfBand = sin(dep2.mul(7).div(max(0.5, Hs)).add(t.mul(1.5)).sub(fn.mul(2)));
    let surf = select(dep2.lessThan(reach), smoothstep(0.8, 1.0, surfBand).mul(float(1).sub(dep2.div(reach))).mul(0.85).mul(float(1).sub(swB)), float(0));
    const beat = sin(t.mul(Number(CF.beat.toFixed(2))).add(fn.mul(4)));
    const cd = oCoast(S, xz).toVar('sea_cd');
    const edge = oCoastFoam(S, xz, cd, select(swRun.greaterThanEqual(0), swRun, beat.mul(0.5).add(0.5)), beat).mul(float(1).sub(swB));
    const hull = float(1).sub(smoothstep(0, Hs.mul(0.6).add(0.8), hd)).mul(sin(t.mul(1.9).add(xz.x.mul(0.7)).add(xz.y.mul(0.5))).mul(0.45).add(0.55));
    const capW = S.wind.add(S.turb.mul(10));
    let caps = smoothstep(0.75, 1.25, vCrest.add(fn.sub(0.5).mul(0.35))).mul(smoothstep(5.0, 12.0, capW));
    const lace = smoothstep(0.42, 0.78, noise(xz.mul(5).add(t.mul(0.2))).mul(0.65).add(mix(noise(xz.mul(17).sub(t.mul(0.4))), 0.5, far).mul(0.35)));
    const along = dot(xz, S.dir), across = dot(xz, vec2(S.dir.y.negate(), S.dir.x));
    const drift = smoothstep(0.66, 0.92, noise(vec2(along.mul(0.12).sub(t.mul(0.9)), across.mul(2.6))).mul(0.7).add(noise(vec2(along.mul(0.4), across.mul(7))).mul(0.3)))
      .mul(smoothstep(0.45, 0.75, noise(xz.mul(0.08).add(t.mul(0.05))))).mul(smoothstep(12.0, 20.0, S.wind));
    caps = max(caps, smoothstep(0.55, 1.1, vCrest).mul(smoothstep(14.0, 22.0, capW)));
    const chop = S.turb.mul(smoothstep(0.5, 0.85, fn.add(clamp(vCrest, 0, 1).mul(0.25))));
    surf = mix(surf, oShoreFoam(S, xz, sB, sMf), S.shoreOn.mul(smoothstep(0, 0.3, sMf)));
    const cover = max(max(max(surf, edge), max(max(hull.mul(0.9), caps), max(drift.mul(0.8), chop.mul(0.8)))), swFoam);
    const foam = clamp(cover.mul(mix(lace, 1, cover.mul(cover).mul(0.6))).mul(smoothstep(0.3, 0.6, fn.add(0.2))), 0, 1).mul(0.9).mul(float(1).sub(slick.mul(0.75)))
      .mul(oWashK(vWorld.y.sub(S.level).sub(max(el, 0)), cd));
    // clear where it is shallow, opaque deep down and at grazing angles (how far down you see: render/waterOptics.js)
    const vis = wVis(S, T);
    const alpha0 = select(S.hasBathy.greaterThan(0.5),
      mix(T.mul(0.4).add(0.22), 1, pow(smoothstep(0, vis, dep2), 0.75)),
      mix(T.mul(0.35).add(0.3), 1, pow(smoothstep(0, min(5.0, vis), dep2), 0.6)));
    const alpha = min(1, alpha0.add(S.grease.mul(0.06)).add(S.turb.mul(0.08)));
    pN.assign(N);
    pFoam.assign(foam);
    pFres.assign(fres);
    pV.assign(V);
    pSlick.assign(slick);
    pA.assign(clamp(max(alpha.add(fres.mul(0.5)), foam), 0, 1));
    return vec4(mix(wcol, vec3(0.92, 0.95, 0.96), foam), 1);
  });
  n.colorNode = surface();
  n.opacityNode = pA;
  n.roughnessNode = mix(float(m.roughness).add(ref(U.uRain, 'float').mul(0.08)), 0.9, pFoam);
  // (the side seen: from under the sea its normal turned down, as gl_FrontFacing on WebGL)
  n.normalNode = normalize(cameraViewMatrix.mul(vec4(pN, 0)).xyz).mul(select(frontFacing, float(1), float(-1)));
  // the scene or the sky mirrored in the water (Fresnel), not on the foam; the sun's glitter, an oil film's rainbow
  // (after the light, before the fog: where WebGL's opaque_fragment has it; the scene seen through it is the GL path's only)
  const lit = n.setupLighting.bind(n);
  n.setupLighting = (builder) => {
    const out = lit(builder);
    const refl = wReflection(S, vWorld, pN, S.sky.mul(0.95));
    const keep = float(1).sub(pFoam);
    return mix(out, refl, pFres.mul(keep).mul(0.85)).add(wGlint(S, pN, pV, vWorld.xz, pSlick).add(wSheen(S, pN, pV, vWorld.xz, pSlick).mul(S.sky)).mul(keep));
  };
  return n;
}

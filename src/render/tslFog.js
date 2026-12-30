import * as THREE from 'three';
import {
  Fn, Loop, float, vec2, vec3, vec4, uniform, uniformArray, screenUV, screenCoordinate, getViewPosition, cameraProjectionMatrixInverse,
  cameraWorldMatrix, cameraPosition, exp, exp2, pow, max, min, clamp, mix, dot, length, normalize, fract, smoothstep, select,
  abs, floor, textureLoad,
} from 'three/tsl';
import GPU_RULES from '../files/rules/gpuPath.json' with { type: 'json' };
import { VFOG_RULES, VFOG_TERMS, VFOG_MAX_LAMPS, weatherMedium, FogGround } from './froxelFog.js';
import { SO_RULES } from './specularOcclusion.js';

/**
 * The volumetric fog and the specular occlusion on the WebGPU path (AAA-24, WP-FOG; WebGL's: render/froxelFog.js,
 * render/specularOcclusion.js; the numbers: src/files/rules/volumetricFog.json). Nodes of render/nodePost.js's graph:
 *
 *   fogMarchNode(color, depth, U, { steps, lights })
 *              each pixel's ray marched from the eye to the scene's depth (or the tier's far), `steps` samples jittered
 *              each frame (TRAA averages them): the same medium as WebGL's cells (the weather's terms by the height over
 *              the ground, the far fade, the fire's smoke), the sun by Henyey-Greenstein's phase, the sky, the lamps and
 *              the fire; summed front to back as WebGL's integrate pass → colour × T + S. No shadow map on this path yet
 *              (no shafts, no carve: gpuPath.json postLeft), no froxel grid (a compute pass's work)
 *              WP-FOG2: the ground under the ray from WebGL's map round the eye (froxelFog.js FogGround), read at the ray's
 *              two ends (the eye, the scene's point or the far end) and lerped along it: fog in a valley seen from a hill
 *              sits in the valley (WebGL's grid reads it under each cell); the lamps' shadows not on this path
 *   fogUniforms()  the uniforms it reads; setFogUniforms(U, o) fills them from render/froxelFog.js setScene's inputs
 *   soNode(NdotV, ao, rough, metal, strength)  the factor the frame is multiplied by: Lagarde's specular occlusion on the
 *              specular share (the AO three's GTAONode's); clamped to [0, 1] (it only darkens)
 *   finiteOr(x, d)  x where it is a number, d where it is a NaN or an Inf (|x| < gpuPath.json post.finiteMax: false for both);
 *              not for a texture read (a select is a branch)
 */

export function fogUniforms() {
  const v4 = () => new THREE.Vector4();
  const U = {
    med: uniformArray(Array.from({ length: VFOG_TERMS }, v4), 'vec4'),
    medH: uniformArray(new Array(VFOG_TERMS).fill(0), 'float'),
    groundY: uniform(0),
    far: uniform(96),
    time: uniform(0),
    frame: uniform(0),
    wind: uniform(new THREE.Vector3()),
    sunDir: uniform(new THREE.Vector3(0.4, 0.8, 0.3).normalize()),
    sunCol: uniform(new THREE.Color(0, 0, 0)),
    skyCol: uniform(new THREE.Color(0, 0, 0)),
    phaseG: uniform(VFOG_RULES.light.phaseG),
    fireP: uniform(new THREE.Vector4(0, -1e4, 0, 0)),
    lampP: uniformArray(Array.from({ length: VFOG_MAX_LAMPS }, v4), 'vec4'),
    lampC: uniformArray(Array.from({ length: VFOG_MAX_LAMPS }, v4), 'vec4'),
    lampD: uniformArray(Array.from({ length: VFOG_MAX_LAMPS }, v4), 'vec4'),
    // (WP-FOG2: the ground map round the eye, as WebGL's: its texture, its box, the pool toward the low ground)
    ground: new FogGround(),
    groundBox: uniform(new THREE.Vector4(0, 0, 1, 0)),
    pool: uniform(VFOG_RULES.ground.pool),
  };
  return U;
}

/** The uniforms from the frame's inputs (as FroxelFogPass.setScene's). */
export function setFogUniforms(U, { weather, groundY = 0, wind = null, time = 0, sunDir = null, sunCol = null, skyCol = null, lamps = [], fire = null, far = null, lights = VFOG_MAX_LAMPS, eye = null, groundAt = null, groundKey = null } = {}) {
  const L = VFOG_RULES.light;
  const terms = weatherMedium(weather ?? {});
  for (let i = 0; i < VFOG_TERMS; i++) {
    const t = terms[i];
    U.med.array[i].set(t?.albedo[0] ?? 0, t?.albedo[1] ?? 0, t?.albedo[2] ?? 0, t?.density ?? 0);
    U.medH.array[i] = t?.height ?? 0;
  }
  U.groundY.value = groundY;
  U.time.value = time;
  U.frame.value = (U.frame.value + 1) % 4096;
  if (far) U.far.value = far;
  if (wind) U.wind.value.set(wind[0] ?? 0, wind[1] ?? 0, wind[2] ?? 0);
  if (sunDir) U.sunDir.value.copy(sunDir).normalize();
  if (sunCol) U.sunCol.value.copy(sunCol).multiplyScalar(L.sun);
  if (skyCol) U.skyCol.value.copy(skyCol).multiplyScalar(L.sky);
  const n = Math.min(lights, lamps.length, VFOG_MAX_LAMPS);
  for (let i = 0; i < VFOG_MAX_LAMPS; i++) {
    const r = lamps[i];
    if (i < n) {
      U.lampP.array[i].set(r.p[0], r.p[1], r.p[2], r.range || 0);
      U.lampD.array[i].set(r.dir[0], r.dir[1], r.dir[2], r.cosOuter ?? -2);
      U.lampC.array[i].set(r.col[0] * L.lamps, r.col[1] * L.lamps, r.col[2] * L.lamps, r.cosInner ?? -1);
    } else U.lampC.array[i].set(0, 0, 0, -1);
  }
  const S = VFOG_RULES.smoke;
  if (fire && fire.strength > 0) U.fireP.value.set(fire.pos.x, fire.pos.y, fire.pos.z, S.density * Math.min(1, fire.strength));
  else U.fireP.value.w = 0;
  // (WP-FOG2) the ground map round the eye (refilled as it moves), else the ground under the eye
  if (U.ground) {
    if (!groundAt || !eye) U.ground.box.w = 0;
    else U.ground.update({ eye, far: U.far.value, heightAt: groundAt, key: groundKey, time, fallback: groundY });
    U.groundBox.value.copy(U.ground.box);
    U.pool.value = VFOG_RULES.ground.pool;
  }
  return U;
}

/** Henyey-Greenstein (per sr), as froxelFog.js hgPhase. */
export const hgNode = (g, mu) => float(1).sub(g.mul(g)).div(pow(max(float(1).add(g.mul(g)).sub(g.mul(2).mul(mu)), 1e-6), 1.5).mul(4 * Math.PI));

/**
 * The medium's ground at the world point xz (a vec2 node) from the map (WP-FOG2; as froxelFog.js vfGround and FogGround
 * groundAt): bilinear by four texel loads (a float texture, nearest), lowered toward the low ground by pool; the ground
 * under the eye outside the map. The loads are made whatever the box says (clamped), the choice after them.
 */
export function groundNode(xz, U) {
  const B = U.groundBox;
  const n = B.w;
  const top = max(n.sub(1), 0);
  const q = xz.sub(B.xy).mul(B.z).sub(0.5);
  const qc = clamp(q, vec2(0), vec2(top, top));
  const i0 = floor(qc);
  const i1 = min(i0.add(1), vec2(top, top));
  const fq = qc.sub(i0);
  const ld = (x, y) => textureLoad(U.ground.tex, vec2(x, y)).xy;
  const g = mix(mix(ld(i0.x, i0.y), ld(i1.x, i0.y), fq.x), mix(ld(i0.x, i1.y), ld(i1.x, i1.y), fq.x), fq.y);
  const pooled = mix(g.x, min(g.y, g.x), U.pool);
  const lo = float(-0.5), hi = n.sub(0.5);
  const inside = n.greaterThan(0.5).and(q.x.greaterThanEqual(lo)).and(q.y.greaterThanEqual(lo)).and(q.x.lessThanEqual(hi)).and(q.y.lessThanEqual(hi));
  return select(inside, pooled, U.groundY);
}

/**
 * The fog over the colour (vec4 node) by the scene's depth (a texture node of it): see the head. steps and lights are
 * the tier's (the graph is built again when they change).
 */
export function fogMarchNode(color, depth, U, { steps = 16, lights = 4 } = {}) {
  const M = VFOG_RULES.medium, Sm = VFOG_RULES.smoke;
  const nL = Math.min(VFOG_MAX_LAMPS, Math.max(0, lights | 0));
  const nS = Math.max(1, steps | 0);
  return Fn(() => {
    const d = depth.sample(screenUV).r;
    const vp = getViewPosition(screenUV, d, cameraProjectionMatrixInverse);
    const wp = cameraWorldMatrix.mul(vec4(vp, 1)).xyz;
    const eye = cameraPosition;
    const ray = wp.sub(eye);
    const len = length(ray);
    const rd = ray.div(max(len, 1e-4));
    // the sky: the volume's whole depth; else the depth along the view (as the cells'), capped at far
    const zView = vp.z.negate();
    const zEnd = select(d.greaterThanEqual(0.999999), U.far, min(zView, U.far));
    const tEnd = zEnd.mul(len.div(max(zView, 1e-4)));
    const tMax = select(d.greaterThanEqual(0.999999), U.far, tEnd);
    const dt = tMax.div(nS);
    const jit = fract(float(52.9829189).mul(fract(dot(screenCoordinate.xy, vec2(0.06711056, 0.00583715)))).add(U.frame.mul(0.6180339887)));
    const S = vec3(0).toVar();
    const Tr = float(1).toVar();
    const phase = hgNode(U.phaseG, dot(rd, U.sunDir));
    // (WP-FOG2: the ground at the ray's two ends, lerped along it; the ground under the eye where there is no map)
    const gEye = U.ground ? groundNode(eye.xz, U).toVar() : U.groundY;
    const gEnd = U.ground ? groundNode(eye.xz.add(rd.xz.mul(tMax)), U).toVar() : U.groundY;
    Loop(nS, ({ i }) => {
      const t = float(i).add(jit).mul(dt);
      const p = eye.add(rd.mul(t));
      const h = p.y.sub(mix(gEye, gEnd, t.div(max(tMax, 1e-4))));
      let sig = float(0);
      let sca = vec3(0);
      for (let k = 0; k < VFOG_TERMS; k++) {
        const m = U.med.element(k);
        const hk = U.medH.element(k);
        const dk = m.w.mul(select(hk.greaterThan(0), exp(max(h, 0).negate().div(max(hk, 1e-3))), float(1)));
        sig = sig.add(dk);
        sca = sca.add(m.xyz.mul(dk));
      }
      // the fire's smoke
      const o = p.sub(U.fireP.xyz);
      const sm = U.fireP.w.mul(exp(dot(o.xz, o.xz).negate().div(Sm.radius * Sm.radius))).mul(exp(max(o.y, 0).negate().div(Sm.height))).mul(clamp(o.y.add(1), 0, 1));
      sig = sig.add(sm);
      sca = sca.add(vec3(...Sm.albedo).mul(sm));
      // the far fade (by the depth along the view, as the cells')
      const z = t.mul(zView.div(max(len, 1e-4)));
      const fade = float(1).sub(smoothstep(U.far.mul(M.fadeFrom), U.far, z));
      sig = sig.mul(fade);
      sca = sca.mul(fade);
      let Li = vec3(U.sunCol).mul(phase).add(vec3(U.skyCol));
      for (let k = 0; k < nL; k++) {
        const P = U.lampP.element(k), D = U.lampD.element(k), C = U.lampC.element(k);
        const v = p.sub(P.xyz);
        const d2 = dot(v, v);
        const R = P.w;
        const c = dot(normalize(v), D.xyz);
        const cone = select(D.w.greaterThan(-1.5), smoothstep(D.w, C.w, c), float(1));
        const win = select(R.greaterThan(0), pow(clamp(float(1).sub(pow(d2.div(max(R.mul(R), 1e-4)), 2)), 0, 1), 2), float(1));
        Li = Li.add(C.xyz.mul(cone).mul(win).div(max(d2, 0.25)).mul(0.0795775));
      }
      const st = max(sig, 0);
      const Tj = exp(st.negate().mul(dt));
      const k = select(st.lessThan(1e-5), dt, float(1).sub(Tj).div(max(st, 1e-5)));
      S.addAssign(sca.mul(Li).mul(Tr).mul(k));
      Tr.mulAssign(Tj);
    });
    return vec4(color.rgb.mul(Tr).add(S), color.a);
  })();
}

/** Lagarde's specular occlusion (specularOcclusion.js lagardeSO) as a node. */
export const lagardeNode = (NdotV, ao, rough) => clamp(pow(max(NdotV, 0).add(ao), exp2(rough.mul(-16).sub(1))).sub(1).add(ao), 0, 1);

/**
 * x where it is a number, else d: |x| < gpuPath.json post.finiteMax, a comparison that is false for a NaN and for an Inf.
 * Not in the specular occlusion's factor (WP-GPUWORLD3, fifth pass): with it there, from the third pass, the lead's frame
 * was black but for sparks, and the pass-2 factor with a clamp alone did not do that. The cause is not pinned down: three
 * builds a select as an if/else, and WGSL allows textureSample (implicit derivatives) only in uniform control flow; in a
 * small build the sample is hoisted out of the branch, so that is a suspect, not a finding.
 */
export const finiteOr = (x, d) => select(abs(float(x)).lessThan(float(GPU_RULES.post.finiteMax)), float(x), float(d));

/**
 * The frame's factor: 1 on the diffuse share, Lagarde's so on the specular share (as specularOcclusion.js soBlend with the
 * AO's diffuse left out). It only darkens (WP-GPUWORLD3): its inputs and the factor clamped to [0, 1], by clamp alone
 * (min and max, no branch; see finiteOr for why not more).
 */
export function soNode(NdotV, ao, rough, metal, strength) {
  const f0 = SO_RULES.f0;
  const nv = clamp(NdotV, 0, 1);
  const a = clamp(ao, 0, 1);
  const r = clamp(rough, 0, 1);
  const F = float(f0).add(float(1 - f0).mul(pow(float(1).sub(nv), 5)));
  const one = float(1).sub(r);
  const diel = F.mul(one).mul(one);
  const share = diel.add(float(1).sub(diel).mul(clamp(metal, 0, 1)));
  return clamp(mix(float(1), lagardeNode(nv, a, r), share.mul(clamp(strength, 0, 1))), 0, 1);
}
